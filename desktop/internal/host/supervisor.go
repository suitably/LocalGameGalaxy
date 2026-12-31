// Package host runs the companion server as a child process: what to start, the environment,
// readiness, log and state. It knows no tray, no window and no web page.
package host

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"
)

// State of the server for the user interface.
type State string

const (
	Stopped  State = "stopped"
	Starting State = "starting"
	Running  State = "running"
	Stopping State = "stopping"
	Failed   State = "failed"
)

// Reason says why the state is Failed; the user interface has a text for each (locales).
type Reason string

const (
	NoReason        Reason = ""
	ServerMissing   Reason = "server_missing"
	PortTaken       Reason = "port_taken"
	FolderMissing   Reason = "folder_missing"
	NoAnswer        Reason = "no_answer"
	StartFailed     Reason = "start_failed"
	StoppedByItself Reason = "stopped_by_itself"
)

// Error of a start that cannot work, with the reason the user reads.
type StartError struct {
	Reason Reason
	Err    error
}

func (e *StartError) Error() string { return e.Err.Error() }
func (e *StartError) Unwrap() error { return e.Err }

// Process is a running child. Wait returns once, when it has ended.
type Process interface {
	Wait() error
	// Terminate asks it to end, Kill ends it with everything it started.
	Terminate()
	Kill()
}

// Status is one moment of the supervisor.
type Status struct {
	State  State
	Reason Reason
	// Port of the current or last run.
	Port int
	// Rooms reports whether the room listener runs (direct party rooms).
	Rooms bool
}

// Supervisor runs at most one server at a time.
type Supervisor struct {
	// MakeLaunch gives the launch of the next start, so changed settings apply then.
	MakeLaunch func() (Launch, error)
	// OnChange is called after the status changed, never with a lock held. Calls may overlap:
	// read Status in it.
	OnChange func()

	start        func(Launch, *lineWriter) (Process, error)
	readiness    func(context.Context, int, string) Readiness
	rooms        func(context.Context, int, string) bool
	portBusy     func(int) bool
	pollEvery    time.Duration
	readyTimeout time.Duration
	killAfter    time.Duration
	roomTries    int

	log logBook

	// op serialises Start, Stop and Restart; mu guards the fields below.
	op     sync.Mutex
	mu     sync.Mutex
	status Status
	run    *run
}

type run struct {
	launch  Launch
	process Process
	cancel  context.CancelFunc
	ended   chan struct{}
	// stopping: the user asked for the end; failure: the app ended it for this reason.
	stopping bool
	failure  Reason
}

// NewSupervisor returns a supervisor that starts real processes.
func NewSupervisor(makeLaunch func() (Launch, error), onChange func()) *Supervisor {
	return &Supervisor{
		MakeLaunch: makeLaunch,
		OnChange:   onChange,
		start:      startProcess,
		readiness:  CheckReadiness,
		rooms:      RoomListener,
		portBusy:   PortBusy,
		pollEvery:  500 * time.Millisecond,
		// A cold start loads the plugins and scans the library.
		readyTimeout: 60 * time.Second,
		killAfter:    5 * time.Second,
		roomTries:    10,
		status:       Status{State: Stopped},
	}
}

// Status returns the current status.
func (s *Supervisor) Status() Status {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.status
}

// Log returns the last lines, without secrets.
func (s *Supervisor) Log() []string { return s.log.all() }

// Note adds a line of the app itself to the log.
func (s *Supervisor) Note(text string) {
	s.mu.Lock()
	token := ""
	if s.run != nil {
		token = s.run.launch.Token
	}
	s.mu.Unlock()
	s.log.add(Redact("[Nexumia Host] "+text, token))
}

// Start starts the server; it does nothing while one runs. Readiness follows in the status.
func (s *Supervisor) Start() {
	s.op.Lock()
	defer s.op.Unlock()
	s.startLocked()
}

// Stop ends the server and returns when it has ended.
func (s *Supervisor) Stop() {
	s.op.Lock()
	defer s.op.Unlock()
	s.stopLocked()
}

// Restart applies changed settings to a running server. A stopped one stays stopped, a failed
// one is tried again.
func (s *Supervisor) Restart() {
	s.op.Lock()
	defer s.op.Unlock()
	if s.Status().State == Stopped {
		return
	}
	s.stopLocked()
	s.startLocked()
}

// PairingCode asks the running server for a one-time code.
func (s *Supervisor) PairingCode(ctx context.Context) (port int, code string, err error) {
	s.mu.Lock()
	current, state := s.run, s.status.State
	s.mu.Unlock()
	if current == nil || state != Running {
		return 0, "", errors.New("the server is not running")
	}
	code, err = PairingCode(ctx, current.launch.Port, current.launch.Token)
	return current.launch.Port, code, err
}

func (s *Supervisor) startLocked() {
	s.mu.Lock()
	active := s.run != nil
	s.mu.Unlock()
	if active {
		return
	}
	launch, err := s.MakeLaunch()
	if err != nil {
		reason := StartFailed
		if known := (*StartError)(nil); errors.As(err, &known) {
			reason = known.Reason
		}
		s.fail(reason, 0, err.Error())
		return
	}
	if s.portBusy(launch.Port) {
		s.fail(PortTaken, launch.Port, fmt.Sprintf("Port %d is used by another program", launch.Port))
		return
	}
	output := &lineWriter{log: &s.log, token: launch.Token}
	process, err := s.start(launch, output)
	if err != nil {
		s.fail(StartFailed, launch.Port, Redact(err.Error(), launch.Token))
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	current := &run{launch: launch, process: process, cancel: cancel, ended: make(chan struct{})}
	s.set(current, Status{State: Starting, Port: launch.Port})
	go s.watch(current, output)
	go s.awaitReady(ctx, current)
}

func (s *Supervisor) stopLocked() {
	s.mu.Lock()
	current := s.run
	if current != nil {
		current.stopping = true
	}
	s.mu.Unlock()
	if current == nil {
		s.set(nil, Status{State: Stopped, Port: s.Status().Port})
		return
	}
	s.set(current, Status{State: Stopping, Port: current.launch.Port})
	current.process.Terminate()
	select {
	case <-current.ended:
	case <-time.After(s.killAfter):
		current.process.Kill()
		<-current.ended
	}
}

// watch waits for the end of the process and sets the final status of the run.
func (s *Supervisor) watch(current *run, output *lineWriter) {
	err := current.process.Wait()
	current.cancel()
	output.flush()

	s.mu.Lock()
	stopping, failure, wasRunning := current.stopping, current.failure, s.status.State == Running
	s.mu.Unlock()
	next := Status{State: Failed, Reason: failure, Port: current.launch.Port}
	switch {
	case stopping:
		next = Status{State: Stopped, Port: current.launch.Port}
	case failure != NoReason:
	case wasRunning:
		next.Reason = StoppedByItself
	default:
		next.Reason = StartFailed
	}
	if !stopping {
		how := "exit code 0"
		if err != nil {
			how = err.Error()
		}
		s.Note("The server ended: " + how)
	}
	s.set(nil, next)
	close(current.ended)
}

func (s *Supervisor) awaitReady(ctx context.Context, current *run) {
	port, token := current.launch.Port, current.launch.Token
	deadline := time.Now().Add(s.readyTimeout)
	for {
		answer := s.readiness(ctx, port, token)
		switch {
		case ctx.Err() != nil:
			return
		case answer == Ready:
			s.setIf(current, Status{State: Running, Port: port})
			s.awaitRooms(ctx, current)
			return
		case answer == Foreign:
			s.giveUp(current, PortTaken, fmt.Sprintf("Port %d is used by another program", port))
			return
		case time.Now().After(deadline):
			s.giveUp(current, NoAnswer, fmt.Sprintf("The server did not answer within %s", s.readyTimeout))
			return
		}
		if !sleep(ctx, s.pollEvery) {
			return
		}
	}
}

// awaitRooms waits for the room listener, which starts after the server.
func (s *Supervisor) awaitRooms(ctx context.Context, current *run) {
	for range s.roomTries {
		if s.rooms(ctx, current.launch.Port, current.launch.Token) {
			s.setIf(current, Status{State: Running, Port: current.launch.Port, Rooms: true})
			return
		}
		if !sleep(ctx, s.pollEvery) {
			return
		}
	}
	s.Note("The room listener did not start: direct party rooms are not available")
}

func (s *Supervisor) giveUp(current *run, reason Reason, why string) {
	s.Note(why)
	s.mu.Lock()
	current.failure = reason
	s.mu.Unlock()
	current.process.Kill()
}

func (s *Supervisor) fail(reason Reason, port int, why string) {
	s.Note("The server could not start: " + why)
	s.set(nil, Status{State: Failed, Reason: reason, Port: port})
}

func (s *Supervisor) set(current *run, status Status) {
	s.mu.Lock()
	s.run = current
	changed := s.status != status
	s.status = status
	s.mu.Unlock()
	if changed && s.OnChange != nil {
		s.OnChange()
	}
}

// setIf changes the status only while the run is the current one and nobody ends it.
func (s *Supervisor) setIf(current *run, status Status) {
	s.mu.Lock()
	valid := s.run == current && !current.stopping
	if valid {
		s.status = status
	}
	s.mu.Unlock()
	if valid && s.OnChange != nil {
		s.OnChange()
	}
}

func sleep(ctx context.Context, d time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(d):
		return true
	}
}
