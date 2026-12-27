//go:build unix

package host

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

// A real child that starts a helper of its own: both must be gone after the stop.
func TestStopEndsTheHelpersToo(t *testing.T) {
	dir := t.TempDir()
	script := filepath.Join(dir, "server")
	content := "#!/bin/sh\necho \"$SECRET\"\nsleep 60 &\necho $! > helper\nwait\n"
	if err := os.WriteFile(script, []byte(content), 0o755); err != nil {
		t.Fatal(err)
	}
	log := &logBook{}
	process, err := startProcess(Launch{Program: script, Dir: dir, Env: append(os.Environ(), "SECRET=tok")},
		&lineWriter{log: log, token: "tok"})
	if err != nil {
		t.Fatal(err)
	}
	var helper int
	for helper == 0 {
		data, _ := os.ReadFile(filepath.Join(dir, "helper"))
		helper, _ = strconv.Atoi(strings.TrimSpace(string(data)))
		time.Sleep(5 * time.Millisecond)
	}
	process.Terminate()
	_ = process.Wait()
	for range 200 {
		if syscall.Kill(helper, 0) != nil || zombie(helper) {
			if got := log.all(); len(got) != 1 || got[0] != hidden {
				t.Errorf("log = %q", got)
			}
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Error("the helper still runs")
}

// Containers without an init process keep ended orphans as zombies.
func zombie(pid int) bool {
	data, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	return err == nil && strings.Contains(string(data), ") Z ")
}

func TestStartOfAMissingProgram(t *testing.T) {
	if _, err := startProcess(Launch{Program: filepath.Join(t.TempDir(), "no")}, &lineWriter{log: &logBook{}}); err == nil {
		t.Error("no error")
	}
}
