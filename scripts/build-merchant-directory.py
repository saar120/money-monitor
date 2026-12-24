"""Build the ODbL merchant index from a public Geofabrik extract. No household inputs."""
import collections
import json
import re
import sys
import unicodedata

import osmium

GROUPS = {
    "groceries": "supermarket convenience greengrocer butcher seafood deli grocery frozen_food",
    "restaurants": "restaurant fast_food food_court ice_cream",
    "cafe-bar": "cafe pub bar biergarten",
    "fuel": "fuel",
    "clothing": "clothes shoes fashion sportswear",
    "house-expenses": "furniture houseware doityourself hardware homeware",
    "fitness": "fitness_centre fitness_station",
    "health": "pharmacy optician clinic dentist doctors hospital",
    "entertainment": "cinema theatre bowling_alley",
    "shopping": "electronics department_store variety_store toys computer books",
    "vehicle": "car_repair tyres car_parts car_wash",
}
categories = {tag: group for group, tags in GROUPS.items() for tag in tags.split()}
names = collections.defaultdict(set)
places = collections.Counter()
brands = set()
# Common descriptors and place names can also be tagged as brands.
generic = set(
    "israel studio family market classic select golden palace garden "
    "discount independent general berlin ethiopian stores royal ישראל סטודיו שוק דיסקאונט".split()
)
source = osmium.FileProcessor(sys.argv[1]).with_filter(
    osmium.filter.KeyFilter("shop", "amenity", "leisure")
)
for place in source:
    tags = place.tags
    groups = {categories[tags[key]] for key in ("shop", "amenity", "leisure") if tags.get(key) in categories}
    if not groups:
        continue
    aliases = set()
    for key in ("name", "name:he", "name:en", "brand", "brand:he", "brand:en"):
        value = tags.get(key)
        if not value:
            continue
        name = re.sub(r"[^\w]+|_+", " ", unicodedata.normalize("NFKC", value).lower()).strip()
        if 4 <= len(name) <= 60 and re.search("[a-zא-ת]", name) and not re.search(r"\d{5}", name):
            names[name].update(groups)
            aliases.add(name)
            if key.startswith("brand"):
                brands.add(name)
    # Translations and brand tags on one feature are not independent locations.
    places.update(aliases)

index = {group: [] for group in GROUPS}
for name, groups in sorted(names.items()):
    if name in generic or (" " not in name and places[name] < 2 and name not in brands):
        continue
    if len(groups) == 1:
        index[next(iter(groups))].append(name)
print(json.dumps(index, ensure_ascii=False, separators=(",", ":")))
