"""The server's downloads, for the main row and the downloads page."""
from ludus import demo
from ludus.server import client
from ludus.server_monitor import ServerMonitor


class DownloadsMonitor(ServerMonitor):
    def fetch(self, port, token):
        return client.download_jobs(port, token)

    def demo_value(self):
        return list(demo.JOBS)

    @property
    def jobs(self):
        """The newest list, None without one."""
        return self.value

    @jobs.setter
    def jobs(self, jobs):
        self.value = jobs
