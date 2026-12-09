import pytest

from retail_pipeline import storage


@pytest.mark.integration
def test_put_get_exists_roundtrip():
    storage.put_bytes("test/a.txt", b"x")
    assert storage.exists("test/a.txt") is True
    assert storage.get_bytes("test/a.txt") == b"x"
    assert storage.exists("test/none") is False
