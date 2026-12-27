package host

import (
	"os/exec"
	"time"
)

// startProcess starts the server. Both output streams go to one writer.
func startProcess(launch Launch, output *lineWriter) (Process, error) {
	command := exec.Command(launch.Program)
	command.Dir = launch.Dir
	command.Env = launch.Env
	command.Stdout = output
	command.Stderr = output
	// A left-over child that keeps the output open must not keep Wait from returning.
	command.WaitDelay = 2 * time.Second
	return startOS(command)
}
