# Offline categorization

The desktop app includes a merchant directory. The paired iPhone uses the same decisions via the desktop API. Select **Settings → Advanced → Unmatched transactions → Review locally** to disable external categorization. Without credentials, unfamiliar purchases also go to review. Explicit recategorization tries the configured provider first and uses local matching if credentials are missing. In local mode, an inconclusive retry preserves an existing category.

Every import rebuilds the local index from the active database. Reviewed choices take priority over older labels. After 60 days, a one-off manual choice needs supporting history from another month. Three later matching review dates resolve a past conflict. A credit without an original purchase needs matching corrections on two dates. Undo removes a correction from the next import. Local predictions and pending reviews never become training examples. An unclear outgoing Bit or PayBox payment needs a purpose or consistent recipient history before automatic assignment.

## Checking a change

Run `node --import tsx scripts/benchmark-categorization.ts "/path/to/money-monitor.db"` before and after a change. The script reads the database in read-only mode, makes no provider requests and prints aggregates. Cold start uses no personal history. Monthly replay learns from earlier months only. A second replay simulates starting empty and confirming only queued rows after each month. Automatic assignments never feed back into that simulation. Pending reviews and unconfirmed local predictions are excluded from scoring. Set `MIN_AGREEMENT=0.933` to fail the benchmark if chronological agreement falls below 93.3% or there are no automatic assignments. Use `MIN_FEEDBACK_AGREEMENT` for an independent minimum on review-only learning. Compare both automatic coverage and agreement among automatic assignments. Existing categories can include old model decisions, so agreement is a proxy for accuracy.

## Refreshing the directory

The [directory](../src/ai/categorization/merchants.json) is a separate derivative database © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [generator](../scripts/build-merchant-directory.py) reads the [Geofabrik Israel and Palestine extract](https://download.geofabrik.de/asia/israel-and-palestine.html). The source PBF SHA-256 for this build was 82bf699b4d26dd7adb4c8c5fe8f2d3e7ce3ef58c419d55866014f309dc1f2d8a. Refresh with a new extract when needed.

With Python and `osmium` installed, run `python3 scripts/build-merchant-directory.py israel-and-palestine-latest.osm.pbf > src/ai/categorization/merchants.json`. Update the checksum above and rerun the benchmark. The next desktop build bundles the JSON. Keep household data outside the release.
