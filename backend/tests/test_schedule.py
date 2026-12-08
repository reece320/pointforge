from pointforge.domain.schedule import Job, Controller, Port, Instance, PointChoice, generate

def dev(libmap, name):
    return next(d for d in libmap.values() if d["name"] == name)

def job_with(*insts, setting="unset"):
    return Job(id="j", site="42 Example St", location=["HVAC", "Chillers"],
               controllers=[Controller(id="c1", name="OF-1", ports=[Port(id="s1", name="S1", word_order_setting=setting)])],
               instances=list(insts))

def inst(d, n=1, unit=4, tag="CHWP", typ="VSD", iid=None):
    return Instance(id=iid or f"i{n}{d['id']}", device_id=d["id"], controller_id="c1", port_id="s1", tag=tag, n=n,
                    type=typ, unit=unit, points=[PointChoice(point_id=p["id"]) for p in d["points"]])

def test_ach550_reference_job(libmap):
    d = dev(libmap, "ABB ACH550 VSD")
    progs, issues = generate(job_with(inst(d)), libmap)
    p = progs[0]
    assert p.ref == "chwp_1_vsd" and p.display == "CHWP 1 VSD Data"
    assert p.location == "42 Example St / HVAC / Chillers / CHWP 1 VSD Data"
    by = {g.display: g for g in p.points}
    assert by["VSD Current In"].address == "modbus://Uint/40104/4"
    assert by["VSD Temp In"].address == "modbus://Uint/40110/4"
    assert by["VSD Fault In"].address == "modbus://Di/10004/4" and by["VSD Fault In"].microblock == "BNI"
    assert by["VSD Control Word Out"].microblock == "ANO" and by["VSD Control Word Out"].ref == "vsd_control_word_out"
    assert by["VSD Current In"].ref == "vsd_amps_in"
    assert len(p.points) == 13 + 7
    assert [g.address for g in p.points[-7:]] == ["bacnet://"] * 7
    assert not [i for g in p.points for i in g.issues if i.sev == "error"]

def test_clone_unit_ids(libmap):
    d = dev(libmap, "ABB ACH550 VSD")
    progs, _ = generate(job_with(*[inst(d, n, 3 + n) for n in range(1, 5)]), libmap)
    assert [pr.ref for pr in progs] == ["chwp_1_vsd", "chwp_2_vsd", "chwp_3_vsd", "chwp_4_vsd"]
    assert progs[3].points[2].address.endswith("/7")

def test_v28_word_order_conflict(libmap):
    b = dev(libmap, "Belimo Energy Valve")
    s = dev(libmap, "Eastron SDM630 Meter")
    _, issues = generate(job_with(inst(b, 1, 5, "EV"), inst(s, 1, 6, "MSB", "EM")), libmap)
    assert any(i.rule == "V28" for i in issues)

def test_v28_port_setting(libmap):
    b = dev(libmap, "Belimo Energy Valve")
    progs, _ = generate(job_with(inst(b, 1, 5, "EV"), setting="high_first"), libmap)
    assert any(i.rule == "V28" for i in progs[0].issues)

def test_missing_unit_v29(libmap):
    d = dev(libmap, "ABB ACH550 VSD")
    progs, _ = generate(job_with(inst(d, 1, None)), libmap)
    assert any(i.rule == "V29" for g in progs[0].points for i in g.issues)

def test_v16_output_on_input_register(libmap):
    d = dev(libmap, "Eastron SDM630 Meter")
    i = inst(d, 1, 3, "MSB", "EM")
    i.points = [PointChoice(point_id=d["points"][0]["id"], direction="out")]
    progs, _ = generate(job_with(i), libmap)
    assert any(x.rule == "V16" for x in progs[0].points[0].issues)

def test_v01_duplicate(libmap):
    d = dev(libmap, "ABB ACH550 VSD")
    i = inst(d)
    i.points = [PointChoice(point_id="p3"), PointChoice(point_id="p3", display="Copy In", ref="copy_in")]
    progs, _ = generate(job_with(i), libmap)
    assert any(x.rule == "V01" for x in progs[0].points[1].issues)

def test_blocked_point_is_error(libmap):
    d = dev(libmap, "Belimo Energy Valve V3")
    progs, _ = generate(job_with(inst(d, 1, 5, "EV", "EV")), libmap)
    errs = [i for g in progs[0].points for i in g.issues if i.sev == "error"]
    assert any(i.rule == "V17" for i in errs)

def test_offset_shift(libmap):
    d = dev(libmap, "ABB ACH550 VSD")
    i = inst(d)
    i.offset_shift = -1
    progs, _ = generate(job_with(i), libmap)
    by = {g.display: g for g in progs[0].points}
    assert by["VSD Current In"].address == "modbus://Uint/40103/4"
    assert by["VSD Fault In"].address == "modbus://Di/10004/4"

def test_probes(libmap):
    d = dev(libmap, "Eastron SDM630 Meter")
    progs, _ = generate(job_with(inst(d, 1, 3, "MSB", "EM")), libmap)
    kinds = [p["kind"] for p in progs[0].probes]
    assert "Mains frequency" in kinds


def test_drive_output_frequency_is_not_a_mains_probe(libmap):
    d = dev(libmap, "ABB ACH550 VSD")
    progs, _ = generate(job_with(inst(d)), libmap)
    probes = progs[0].probes
    assert all(p["kind"] != "Mains frequency" for p in probes)
    assert probes[0]["kind"] == "Compare with the drive keypad"
