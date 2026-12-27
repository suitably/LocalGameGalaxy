package host

import (
	"os/exec"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// windowsProcess lives in a job object: ending the job ends the server and its helpers, and
// Windows ends the job when the app itself is gone.
type windowsProcess struct {
	command *exec.Cmd
	job     windows.Handle
}

func startOS(command *exec.Cmd) (Process, error) {
	// The server is a console program; without this flag a black window opens.
	command.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NO_WINDOW}
	job, err := newJob()
	if err != nil {
		return nil, err
	}
	if err := command.Start(); err != nil {
		_ = windows.CloseHandle(job)
		return nil, err
	}
	if err := assign(job, command.Process.Pid); err != nil {
		_ = command.Process.Kill()
		_ = command.Wait()
		_ = windows.CloseHandle(job)
		return nil, err
	}
	return &windowsProcess{command: command, job: job}, nil
}

func newJob() (windows.Handle, error) {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0, err
	}
	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	info.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	_, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	if err != nil {
		_ = windows.CloseHandle(job)
		return 0, err
	}
	return job, nil
}

func assign(job windows.Handle, pid int) error {
	process, err := windows.OpenProcess(windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE, false, uint32(pid))
	if err != nil {
		return err
	}
	defer windows.CloseHandle(process)
	return windows.AssignProcessToJobObject(job, process)
}

// Wait does not close the job handle: Terminate may still come from another goroutine. The
// handle lives as long as the app; there is one per start.
func (p *windowsProcess) Wait() error {
	err := p.command.Wait()
	p.Kill()
	return err
}

// Terminate is Kill: Windows has no signal that a program without a console window receives.
func (p *windowsProcess) Terminate() { p.Kill() }
func (p *windowsProcess) Kill()      { _ = windows.TerminateJobObject(p.job, 1) }
