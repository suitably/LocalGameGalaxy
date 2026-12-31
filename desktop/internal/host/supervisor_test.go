package host

import (
	"context"
	"errors"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeProcess struct {
	end        chan error
	once       sync.Once
	ignoreTerm bool
	killed     bool
	mu         sync.Mutex
}

func (p *fakeProcess) Wait() error { return <-p.end }
func (p *fakeProcess) exit(err error) {
	p.once.Do(func() { p.end <- err })
}
func (p *fakeProcess) Terminate() {
	if !p.ignoreTerm {
		p.exit(nil)
	}
}
func (p *fakeProcess) Kill() {
	p.mu.Lock()
	p.killed = true
	p.mu.Unlock()
	p.exit(errors.New("killed"))
}

type fixture struct {
	*Supervisor
	mu        sync.Mutex
	processes []*fakeProcess
	seen      []State
	answer    Readiness
	ignore    bool
}

func newFixture(answer Readiness) *fixture {
	f := &fixture{answer: answer}
	f.Supervisor = NewSupervisor(func() (Launch, error) { return Launch{Port: 3000, Token: "tok"}, nil }, nil)
	f.OnChange = func() {
		f.mu.Lock()
		defer f.mu.Unlock()
		f.seen = append(f.seen, f.Status().State)
	}
	f.start = func(_ Launch, output *lineWriter) (Process, error) {
		f.mu.Lock()
		defer f.mu.Unlock()
		p := &fakeProcess{end: make(chan error, 1), ignoreTerm: f.ignore}
		f.processes = append(f.processes, p)
		_, _ = output.Write([]byte("Security Token: tok\n"))
		return p, nil
	}
	f.readiness = func(context.Context, int, string) Readiness { return f.answer }
	f.rooms = func(context.Context, int, string) bool { return true }
	f.portBusy = func(int) bool { return false }
	f.pollEvery, f.killAfter, f.readyTimeout = time.Millisecond, 10*time.Millisecond, 20*time.Millisecond
	return f
}

func (f *fixture) process(i int) *fakeProcess {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.processes[i]
}

func (f *fixture) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.processes)
}

func await(t *testing.T, f *fixture, want Status) {
	t.Helper()
	want.Port = 3000
	for range 1000 {
		if f.Status() == want {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("status = %+v, want %+v; log %q", f.Status(), want, f.Log())
}

var running = Status{State: Running, Rooms: true}

func TestStartRunStop(t *testing.T) {
	f := newFixture(Ready)
	f.Start()
	await(t, f, running)
	f.Start()
	if f.count() != 1 {
		t.Error("a second start must not start a second server")
	}
	f.Stop()
	await(t, f, Status{State: Stopped})
	if !slices.Equal(f.seen, []State{Starting, Running, Running, Stopping, Stopped}) {
		t.Errorf("states = %v", f.seen)
	}
	if got := f.Log(); !slices.Equal(got, []string{"Security Token: [hidden]"}) {
		t.Errorf("log = %q", got)
	}
}

func TestStopKillsAServerThatIgnoresTheSignal(t *testing.T) {
	f := newFixture(Ready)
	f.ignore = true
	f.Start()
	await(t, f, running)
	f.Stop()
	await(t, f, Status{State: Stopped})
	if !f.process(0).killed {
		t.Error("not killed")
	}
}

func TestFailures(t *testing.T) {
	for name, c := range map[string]struct {
		prepare func(*fixture)
		after   func(*fixture)
		want    Reason
	}{
		"port taken":   {prepare: func(f *fixture) { f.portBusy = func(int) bool { return true } }, want: PortTaken},
		"other server": {prepare: func(f *fixture) { f.answer = Foreign }, want: PortTaken},
		"no answer":    {prepare: func(f *fixture) { f.answer = Waiting }, want: NoAnswer},
		"cannot start": {prepare: func(f *fixture) {
			f.start = func(Launch, *lineWriter) (Process, error) { return nil, errors.New("no") }
		}, want: StartFailed},
		"ends at start": {prepare: func(f *fixture) { f.answer, f.readyTimeout = Waiting, time.Minute }, after: func(f *fixture) { f.process(0).exit(nil) }, want: StartFailed},
		"ends later":    {after: func(f *fixture) { f.process(0).exit(errors.New("exit status 1")) }, want: StoppedByItself},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFixture(Ready)
			if c.prepare != nil {
				c.prepare(f)
			}
			f.Start()
			if c.after != nil {
				if c.want == StoppedByItself {
					await(t, f, running)
				}
				c.after(f)
			}
			await(t, f, Status{State: Failed, Reason: c.want})
			if len(f.Log()) == 0 {
				t.Error("the log says nothing")
			}
		})
	}
}

func TestReasonOfTheLaunch(t *testing.T) {
	f := newFixture(Ready)
	f.MakeLaunch = func() (Launch, error) {
		return Launch{}, &StartError{Reason: FolderMissing, Err: errors.New("gone")}
	}
	f.Start()
	if got := f.Status(); got.State != Failed || got.Reason != FolderMissing {
		t.Errorf("status = %+v", got)
	}
}

func TestRestart(t *testing.T) {
	f := newFixture(Ready)
	f.Restart()
	if f.count() != 0 {
		t.Fatal("a stopped server must stay stopped")
	}
	f.Start()
	await(t, f, running)
	f.Restart()
	await(t, f, running)
	if f.count() != 2 {
		t.Errorf("%d starts", f.count())
	}
}

func TestRestartTriesAFailedServerAgain(t *testing.T) {
	f := newFixture(Ready)
	f.portBusy = func(int) bool { return true }
	f.Start()
	f.portBusy = func(int) bool { return false }
	f.Restart()
	await(t, f, running)
}

func TestWithoutRooms(t *testing.T) {
	f := newFixture(Ready)
	f.rooms = func(context.Context, int, string) bool { return false }
	f.Start()
	await(t, f, Status{State: Running})
	for range 1000 {
		if strings.Contains(strings.Join(f.Log(), "\n"), "room listener did not start") {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Error("the log does not say that rooms are missing")
}
