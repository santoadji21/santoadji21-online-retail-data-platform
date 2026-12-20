"""Pengganti setproctitle tanpa aksi untuk Airflow lokal di macOS (dipasang lewat PYTHONPATH oleh scripts/local_airflow.sh).

setproctitle (semua versi yang diuji: 1.3.4, 1.3.6, 1.3.8) memanggil CoreFoundation saat mengganti nama proses di proses hasil
fork, dan pada macOS 27.3 sekitar separuh panggilan itu berakhir SIGSEGV. Gunicorn webserver dan log server scheduler/
triggerer memanggilnya di setiap worker baru, jadi worker mati terus ("Worker ... was sent SIGSEGV"). Nama proses hanya
kosmetik (Activity Monitor/ps), jadi modul ini menyimpan judul di memori tanpa menyentuh sistem operasi. Docker (Linux)
memakai setproctitle asli.
"""

__version__ = "1.3.4+noop"
_title = ""
_thread_title = ""


def setproctitle(title, *args, **kwargs):
    global _title
    _title = str(title)


def getproctitle():
    return _title


def setthreadtitle(title, *args, **kwargs):
    global _thread_title
    _thread_title = str(title)


def getthreadtitle():
    return _thread_title
