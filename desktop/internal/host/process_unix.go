//go:build unix

package host

import (
	"os/exec"
	"runtime"
	"syscall"
)

// unixProcess is the leader of its own process group, so the server's helpers end with it.
type unixProcess struct {
	command *exec.Cmd
	done    chan error
}

func startOS(command *exec.Cmd) (Process, error) {
	command.SysProcAttr = groupAttributes()
	process := &unixProcess{command: command, done: make(chan error, 1)}
	started := make(chan error)
	go func() {
		// Linux ends the child when the thread that started it ends (Pdeathsig), so this
		// thread stays until then.
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		err := command.Start()
		started <- err
		if err == nil {
			process.done <- command.Wait()
		}
	}()
	if err := <-started; err != nil {
		return nil, err
	}
	return process, nil
}

func (p *unixProcess) Wait() error {
	err := <-p.done
	// What the server left behind in its group.
	p.signal(syscall.SIGKILL)
	return err
}

func (p *unixProcess) Terminate() { p.signal(syscall.SIGTERM) }
func (p *unixProcess) Kill()      { p.signal(syscall.SIGKILL) }

func (p *unixProcess) signal(signal syscall.Signal) {
	_ = syscall.Kill(-p.command.Process.Pid, signal)
}
