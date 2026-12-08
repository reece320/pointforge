import json

from pointforge.library.build import apply_updates


def test_updates_file_adds_device_and_verifies_point(tmp_path):
    lib = {"devices": [{"id": "dev_a", "name": "A", "points": [{"id": "p1", "status": "reviewed", "evidence": []}]}]}
    f = tmp_path / "pointforge-updates 2026-12-08 Sam.json"
    f.write_text(json.dumps({
        "format": "pointforge-updates", "version": 1, "from": "Sam",
        "devices": [{"id": "dev_new", "name": "New", "custom": True, "points": []}],
        "verifications": [{"id": "dev_a__p1", "device_id": "dev_a", "point_id": "p1", "count": 2,
                           "last_at": "2026-12-01T10:00:00Z", "last_site": "Hospital", "observed": "50.0"},
                          {"id": "x", "device_id": "dev_missing", "point_id": "p9"}],
        "changes": [{"device_name": "A", "point_name": "(word order)", "text": "Low first", "evidence": "Hospital"}],
    }))
    s = apply_updates(lib, [f])
    ids = [d["id"] for d in lib["devices"]]
    assert "dev_new" in ids and "custom" not in lib["devices"][-1]
    p = lib["devices"][0]["points"][0]
    assert p["status"] == "field_verified" and "Hospital" in p["evidence"][0]
    assert s["verifications"] == 1 and s["unmatched"] == 1 and len(s["changes"]) == 1


def test_rejects_other_json(tmp_path):
    f = tmp_path / "x.json"
    f.write_text("{}")
    try:
        apply_updates({"devices": []}, [f])
    except ValueError:
        return
    raise AssertionError("expected ValueError")
