def test_counts(lib):
    assert len(lib["devices"]) == 198
    assert sum(len(d["points"]) for d in lib["devices"]) == 5637

def find(libmap, name):
    return next(d for d in libmap.values() if d["name"] == name)

def pt(d, name):
    return next(p for p in d["points"] if p["name"] == name)

def test_legacy_corrections(libmap):
    a580 = find(libmap, "ABB ACH580 VSD")
    t = pt(a580, "VSD Drive Temp (% of trip)")
    assert (t["table"], t["offset"]) == ("holding_register", 510)
    moxa = find(libmap, "MOXA E1200 Series")
    assert all(p["table"] == "discrete_input" for p in moxa["points"] if p["name"].startswith("DI"))
    assert pt(moxa, "DI15")["offset"] == 15
    dan = find(libmap, "Danfoss HVAC VSD")
    assert pt(dan, "VSD Fault")["bit"] == 3
    assert not any(p["blocked"] for d in libmap.values() if d["legacy_site_sheet"] for p in d["points"])

def test_blocked_open_errors(libmap):
    blocked = [(d["name"], p["name"]) for d in libmap.values() for p in d["points"] if p["blocked"]]
    names = {n for n, _ in blocked}
    assert len(blocked) == 12
    assert {"Belimo Energy Valve V3", "Condair RS EL GS", "E+E EE160 RH-T"} <= names

def test_field_verified_ach550(libmap):
    d = find(libmap, "ABB ACH550 VSD")
    assert sum(p["status"] == "field_verified" for p in d["points"]) == 9

def test_word_orders(libmap):
    assert find(libmap, "Carlo Gavazzi EM24 Meter")["word_order"]["value"] == "low_first"
    assert find(libmap, "Belimo Energy Valve")["word_order"]["value"] == "low_first"
    assert find(libmap, "Eastron SDM630 Meter")["word_order"]["value"] == "high_first"
    assert find(libmap, "iEM3000 Series Schneider Meter")["word_order"]["value"] == "high_first"
    assert find(libmap, "Vertiv Liebert UPS")["word_order"]["value"] == "unknown"

def test_pm5300(libmap):
    d = libmap["schneider-pm5300-alc-sheet"]
    assert len(d["points"]) == 33 and d["default_tcp_unit"] == 255
