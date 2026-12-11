from app.parsing import extract_text, find_range, to_ym


def test_dates():
    assert to_ym("Jan 2021") == "2021-01"
    assert to_ym("2019") == "2019-01"
    assert find_range("Intern (Jun 2019 - Dec 2019)") == ("2019-06", "2019-12")
    assert find_range("no dates here") is None


def test_unsupported_file():
    try:
        extract_text("cv.png", b"x")
        assert False
    except ValueError:
        pass
