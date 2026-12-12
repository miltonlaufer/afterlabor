"""Bundle the latest available 2019–2025 World Development Indicators observations."""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import check_output

ROOT = Path(__file__).resolve().parents[1]
CODES = Path("/usr/share/iso-codes/json/iso_3166-1.json")
INDICATORS = {
    "internet": "IT.NET.USER.ZS",
    "industry": "SL.IND.EMPL.ZS",
    "services": "SL.SRV.EMPL.ZS",
    "gdp": "NY.GDP.MKTP.CD",
    "poverty": "SI.POV.DDAY",
    "food": "SN.ITK.SVFI.ZS",
    "life": "SP.DYN.LE00.IN",
    "first_quintile": "SI.DST.FRST.20",
    "second_quintile": "SI.DST.02ND.20",
    "population": "SP.POP.TOTL",
    "births": "SP.DYN.CBRT.IN",
    "deaths": "SP.DYN.CDRT.IN",
}

def load(item):
    key, code = item
    url = f"https://api.worldbank.org/v2/country/all/indicator/{code}?format=json&date=2019:2025&per_page=3000"
    metadata, rows = json.loads(check_output([
        "curl", "--ipv4", "--fail", "--location", "--silent", "--show-error",
        "--retry", "2", "--max-time", "25", url,
    ]))
    if metadata["pages"] != 1:
        raise ValueError(f"{code} needs pagination")
    return key, metadata["lastupdated"], rows

def main():
    lookup = {row["alpha_3"]: row["numeric"] for row in json.loads(CODES.read_text())["3166-1"]}
    lookup["XKX"] = "Kosovo"
    profiles = {}
    revisions = {}
    quintiles = {"first_quintile": {}, "second_quintile": {}}
    with ThreadPoolExecutor() as pool:
        for key, revision, rows in pool.map(load, INDICATORS.items()):
            revisions[key] = revision
            for row in sorted(rows, key=lambda row: row["date"], reverse=True):
                identifier = lookup.get(row["countryiso3code"])
                if identifier and isinstance(row["value"], (int, float)):
                    year = int(row["date"])
                    if key in quintiles:
                        quintiles[key].setdefault(identifier, {})[year] = row["value"]
                    else:
                        profiles.setdefault(identifier, {}).setdefault(key, [row["value"], year])
    for identifier, lowest in quintiles["first_quintile"].items():
        second = quintiles["second_quintile"].get(identifier, {})
        common_years = lowest.keys() & second.keys()
        if common_years:
            year = max(common_years)
            profiles.setdefault(identifier, {})["bottom40"] = [round(lowest[year] + second[year], 4), year]
    out = ROOT / "src/baselines.json"
    out.write_text(json.dumps({"revisions": revisions, "profiles": profiles}, separators=(",", ":"), sort_keys=True) + "\n")
    print(f"Bundled {len(profiles)} World Bank profiles")

if __name__ == "__main__":
    main()
