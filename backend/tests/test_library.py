def test_counts(lib):
    assert len(lib["devices"]) == 203
    assert sum(len(d["points"]) for d in lib["devices"]) == 5820

def find(libmap, name):
    return libmap[name]  # looked up by device id

def pt(d, name):
    return next(p for p in d["points"] if p["name"] == name)

def test_legacy_corrections(libmap):
    a580 = find(libmap, "abb-ach580-vsd")
    t = pt(a580, "VSD Drive Temp (% of trip)")
    assert (t["table"], t["offset"]) == ("holding_register", 510)
    moxa = find(libmap, "moxa-e1200-series")
    assert all(p["table"] == "discrete_input" for p in moxa["points"] if p["name"].startswith("DI"))
    assert pt(moxa, "DI15")["offset"] == 15
    dan = find(libmap, "danfoss-hvac-vsd")
    assert pt(dan, "VSD Fault")["bit"] == 3
    assert not any(p["blocked"] for d in libmap.values() if d["legacy_site_sheet"] for p in d["points"])

def test_blocked_open_errors(libmap):
    blocked = [(d["id"], p["name"]) for d in libmap.values() for p in d["points"] if p["blocked"]]
    names = {i for i, _ in blocked}
    assert len(blocked) == 12
    assert {"belimo-energy-valve-v3", "condair-rs-el-gs", "e-e-ee160-rh-t"} <= names

def test_field_verified_ach550(libmap):
    d = find(libmap, "abb-ach550-vsd")
    assert sum(p["status"] == "field_verified" for p in d["points"]) == 9

def test_word_orders(libmap):
    assert find(libmap, "carlo-gavazzi-em24-meter")["word_order"]["value"] == "low_first"
    assert find(libmap, "belimo-energy-valve")["word_order"]["value"] == "low_first"
    assert find(libmap, "eastron-sdm630-meter")["word_order"]["value"] == "high_first"
    assert find(libmap, "iem3000-series-schneider-meter")["word_order"]["value"] == "high_first"
    assert find(libmap, "vertiv-liebert-ups")["word_order"]["value"] == "unknown"

def test_pm5300(libmap):
    d = libmap["schneider-pm5300-alc-sheet"]
    assert len(d["points"]) == 33 and d["default_tcp_unit"] == 255
