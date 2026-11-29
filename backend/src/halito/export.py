"""Exporta las respuestas de la API como archivos JSON para publicar Hálito como sitio estático.

Las respuestas se piden a la propia API en proceso, así el sitio estático y la API devuelven
exactamente lo mismo. Estructura del directorio de salida:

    manifest.json              fecha de generación y, por variable, su unidad, estaciones y meses
    stations.json              igual que GET /stations
    variables.json             igual que GET /variables
    episodes.json              igual que GET /episodes
    heat.json                  igual que GET /heat
    heat/{periodo}.json        igual que GET /heat/cells?period=…
    frames/{variable}/{AAAA-MM}.json
                               igual que GET /frames para el mes completo

La interfaz arma cualquier semana juntando los meses que necesita.
"""

import calendar
import json
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from httpx import ASGITransport, AsyncClient

from halito.api.main import app


def months_between(first: date, last: date) -> list[date]:
    """Primer día de cada mes entre ``first`` y ``last``, ambos incluidos."""
    months = []
    current = first.replace(day=1)
    while current <= last:
        months.append(current)
        current = current.replace(
            year=current.year + current.month // 12, month=current.month % 12 + 1
        )
    return months


@dataclass(frozen=True)
class ExportSummary:
    files: int
    bytes: int


async def export(
    out: Path,
    *,
    variables: list[str] | None = None,
    report: Callable[[str], None] = print,
) -> ExportSummary:
    """Escribe en ``out`` todos los archivos del sitio estático."""
    out.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []

    def write(relative: str, data: Any) -> None:
        path = out / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
        written.append(path)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://export") as api:

        async def get(path: str, **params: Any) -> Any:
            response = await api.get(path, params=params)
            response.raise_for_status()
            return response.json()

        stations = await get("/stations")
        all_variables = await get("/variables")
        chosen = [v for v in all_variables if variables is None or v["code"] in variables]
        write("stations.json", stations)
        write("variables.json", chosen)
        write("episodes.json", await get("/episodes"))

        heat = await get("/heat")
        write("heat.json", heat)
        for period in heat["periods"]:
            name = period["period"]
            write(f"heat/{name}.json", await get("/heat/cells", period=name))

        manifest: dict[str, Any] = {}
        for variable in chosen:
            code = variable["code"]
            months = months_between(
                date.fromisoformat(variable["first_day"]), date.fromisoformat(variable["last_day"])
            )
            columns: list[int] = []
            for month in months:
                days = calendar.monthrange(month.year, month.month)[1]
                frames = await get("/frames", variable=code, start=month.isoformat(), days=days)
                columns = frames["stations"]
                write(f"frames/{code}/{month:%Y-%m}.json", frames)
            manifest[code] = {
                "unit": variable["unit"],
                "stations": columns,
                "months": [f"{month:%Y-%m}" for month in months],
            }
            report(f"{code:<11} {len(months)} meses")

    write(
        "manifest.json",
        {"generated_at": datetime.now(UTC).isoformat(timespec="seconds"), "frames": manifest},
    )
    return ExportSummary(files=len(written), bytes=sum(path.stat().st_size for path in written))
