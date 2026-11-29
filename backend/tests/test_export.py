import json
from datetime import date
from pathlib import Path

import pytest
from sqlalchemy import Connection

from halito.export import export, months_between


def test_los_meses_incluyen_el_primero_y_el_ultimo_aunque_cambie_el_año() -> None:
    months = months_between(date(2025, 11, 20), date(2026, 2, 3))

    assert months == [date(2025, 11, 1), date(2025, 12, 1), date(2026, 1, 1), date(2026, 2, 1)]


def test_un_solo_dia_da_un_solo_mes() -> None:
    assert months_between(date(2026, 3, 31), date(2026, 3, 31)) == [date(2026, 3, 1)]


async def test_cada_mes_exportado_es_completo_y_coincide_con_el_manifiesto(
    tmp_path: Path, conn: Connection
) -> None:
    """Con los datos que tenga la base: si no hay ozono, el manifiesto queda vacío."""
    summary = await export(tmp_path, variables=["o3"], report=lambda _: None)

    manifest = json.loads((tmp_path / "manifest.json").read_text())
    for name in ("stations", "variables", "episodes", "heat"):
        assert (tmp_path / f"{name}.json").exists()
    assert summary.files == len(list(tmp_path.rglob("*.json")))

    frames = manifest["frames"]
    if not frames:
        pytest.skip("La base no tiene datos de ozono.")
    entry = frames["o3"]
    for month in entry["months"]:
        data = json.loads((tmp_path / "frames" / "o3" / f"{month}.json").read_text())
        year, number = map(int, month.split("-"))
        days = (date(year + number // 12, number % 12 + 1, 1) - date(year, number, 1)).days
        assert len(data["timestamps"]) == days * 24
        assert data["timestamps"][0] == f"{month}-01T00:00:00-05:00"
        assert data["stations"] == entry["stations"]
        assert all(len(row) == len(entry["stations"]) for row in data["values"])
