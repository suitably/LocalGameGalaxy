"""The download summary and the song folder's free space."""
from ludus import downloads, library
from ludus.server.client import Job


def job(status, title="Song", progress=0):
    return Job(title, "Artist", title, status, progress, "")


def test_summary_counts_and_names_the_first_running_job():
    jobs = [job("pending"), job("running", "One", 25), job("running", "Two", 55)]
    jobs += [job("done"), job("error"), job("something else")]
    assert downloads.summary(jobs) == downloads.Summary(1, 2, 1, 1, "Artist – One", 25)
    assert downloads.summary_text(jobs) == "2 running, 1 waiting, 1 failed, 1 done"


def test_summary_of_nothing():
    assert downloads.summary([]) == downloads.Summary()
    assert downloads.summary_text([]) == "No downloads"


def test_job_title_without_an_artist():
    assert downloads.job_title(Job("1", "", "Solo", "done", 100, "")) == "Solo"
    assert downloads.job_title(Job("1", "", "", "done", 100, "")) == "Unknown Song"


def test_free_space(tmp_path):
    assert library.free_space(tmp_path) > 0
    assert library.free_space(tmp_path / "missing") is None
    (tmp_path / "file").write_text("")
    assert library.free_space(tmp_path / "file") is None
