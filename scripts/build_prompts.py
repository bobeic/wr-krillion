"""Rebuild src/prompts.json. Run from the wr-krillion folder: python3 scripts/build_prompts.py

Answers come from data already in the sibling repos, so every answer list is the full set for the current roster:
- ../wildle/src/champions.ts               champions (lanes, region, species, resource, range, WR release year)
- ../wr-calculator/.../wrpocket/<patch>     items, runes, summoner spells
- ../wr-calculator/.../cn-stats, cn-builds  China-server Diamond+ pick rates = how obvious an answer is
- scripts/kit_traits.json                   hand-curated kit traits (stuns, dashes...) from a read of every ability
- League wiki Module:SkinDataWR/data        Wild Rift skins and their skin lines (fetched live)
"""
import json, os, re, collections, urllib.parse, urllib.request

CALC = '../wr-calculator/packages/data'
PATCH = '7.3h'
POINTS = {'Iron': 10, 'Gold': 30, 'Master': 60, 'Challenger': 85, 'Rank 1': 100}
MIN_ANSWERS = 6  # fewer valid answers and the rare tiers are too easy to hit

# Common shorthand players type. Typo tolerance in the game covers near-misses.
NICKNAMES = {
    'miss-fortune': ['mf'], 'twisted-fate': ['tf'], 'dr-mundo': ['mundo'], 'aurelion-sol': ['asol'],
    'jarvan-iv': ['j4', 'jarvan'], 'leblanc': ['lb'], 'kogmaw': ['kog'], 'khazix': ['kha'], 'xin-zhao': ['xin'],
    'master-yi': ['yi'], 'warwick': ['ww'], 'nunu-and-willump': ['nunu', 'nunu willump'], 'caitlyn': ['cait'],
    'ezreal': ['ez'], 'blitzcrank': ['blitz'], 'morgana': ['morg'], 'nautilus': ['naut'], 'orianna': ['ori'],
    'pantheon': ['panth'], 'tristana': ['trist'], 'tryndamere': ['trynd'], 'volibear': ['voli'],
    'heimerdinger': ['heimer', 'donger'], 'fiddlesticks': ['fiddle'], 'kassadin': ['kass'], 'katarina': ['kat'],
    'malphite': ['malph'], 'shyvana': ['shyv'], 'aurelion': [], 'lee-sin': ['lee'], 'tahm-kench': ['tahm'],
    'blade-of-the-ruined-king': ['botrk', 'bork'], 'infinity-edge': ['ie'], 'guardian-angel': ['ga'],
    'bloodthirster': ['bt'], 'deaths-dance': ['dd'], 'lord-dominiks-regards': ['ldr'], 'rabadons-deathcap': ['rabadon', 'deathcap'],
    'zhonyas-hourglass': ['zhonya', 'zhonyas', 'stasis'], 'rod-of-ages': ['roa'], 'black-cleaver': ['bc', 'cleaver'], 'trinity-force': ['triforce', 'tf item'],
}


SKIN_PARENT = [  # sub-lines folded into their parent line
    (r'^Star Guardian', 'Star Guardian'), (r'^Lunar Revel', 'Lunar Revel'), (r'^Arcade', 'Arcade'),
    (r'^Bilgewater', 'Bilgewater'),
]
SKIN_IGNORE = {'N/A', 'Legacy'}  # wiki tags, not real skin lines
SKINLINE_ALIASES = {'Nightbringer and Dawnbringer': ['nightbringer', 'dawnbringer'], 'Star Guardian': ['sg'],
                    'Superheroes Versus Supervillains': ['superheroes', 'supervillains'], 'PROJECT': ['project']}


def skin_lines():
    """{skin line: {champion names}} from the wiki's Wild Rift skin data, released skins only."""
    q = dict(action='query', prop='revisions', rvprop='content', rvslots='main', format='json',
             titles='Module:SkinDataWR/data')
    req = urllib.request.Request('https://wiki.leagueoflegends.com/en-us/api.php?' + urllib.parse.urlencode(q),
                                 headers={'User-Agent': 'wr-krillion-dev'})
    page = list(json.load(urllib.request.urlopen(req))['query']['pages'].values())[0]
    lua = page['revisions'][0]['slots']['main']['*']
    chunks = re.split(r'\n  \["([^"]+)"\]\s*=\s*\{', lua)[1:]
    lines = collections.defaultdict(set)
    for champ, body in zip(chunks[::2], chunks[1::2]):
        for skin in re.findall(r'\n      \["[^"]+"\]\s*=\s*\{(.*?)\n      \}', body, re.S):
            if '"Upcoming"' in skin:
                continue
            m = re.search(r'\["set"\]\s*=\s*\{([^}]*)\}', skin)
            for line in re.findall(r'"([^"]+)"', m.group(1)) if m else []:
                for pat, parent in SKIN_PARENT:
                    if re.match(pat, line):
                        line = parent
                if line not in SKIN_IGNORE:
                    lines[line].add(champ)
    return lines


def ts_json(path):
    s = open(path).read()
    return json.loads(s[s.index('= {') + 2:].rstrip().rstrip(';'))


def en(v):
    return v.get('en') if isinstance(v, dict) else v


def load():
    champs = [json.loads(l.strip().rstrip(',')) for l in open('../wildle/src/champions.ts') if l.strip().startswith('{"id"')]
    snap = f'{CALC}/snapshots/wrpocket/{PATCH}'
    items = json.load(open(f'{snap}/items.json'))
    runes = json.load(open(f'{snap}/runes.json'))
    spells = json.load(open(f'{snap}/spells.json'))
    stats = ts_json(f'{CALC}/src/cn-stats/generated/latest.ts')['ranks']['all']
    builds = ts_json(f'{CALC}/src/cn-builds/generated/latest.ts')['champions']
    return champs, items, runes, spells, stats, builds


def tiers(answers, pop):
    """answers: ids. pop: id -> popularity (higher = more obvious). Returns [[id, tier]] most obvious first."""
    order = sorted(answers, key=lambda a: -pop.get(a, 0))
    # The Rank 1 answer: the rarest one somebody actually plays/builds, so it's findable (Krillion picks for fun too).
    top = ([a for a in order if pop.get(a, 0) > 0] or order)[-1]
    rest = [a for a in order if a != top]
    # The rest split ~35/28/22/15, at least one in each tier, so every prompt has a Challenger answer.
    m = len(rest)
    gold, master, chal = (max(1, round(m * w)) for w in (.28, .22, .15))
    iron = m - gold - master - chal
    names = ['Iron'] * iron + ['Gold'] * gold + ['Master'] * master + ['Challenger'] * chal
    return [[a, t] for a, t in zip(rest, names)] + [[top, 'Rank 1']]


def main():
    champs, items, runes, spells, stats, builds = load()
    by_id = {c['id']: c for c in champs}

    lane_pop = {lane: {r['championId']: r['pickRate'] for r in rows} for lane, rows in stats.items()}
    champ_pop = collections.Counter()
    for rows in lane_pop.values():
        champ_pop.update(rows)
    item_pop, rune_pop = collections.Counter(), collections.Counter()
    for lanes in builds.values():
        for l in lanes:
            for b in l['core']:
                item_pop.update({i: b['pickRate'] for i in b['ids']})
            for b in l['runes']:
                rune_pop.update({i: b['pickRate'] for i in b['ids']})
    # ponytail: no build data for boots (cores are 3 non-boot items); tier-2 boots count as more common than tier-3
    for i in items:
        if en(i['category']) == 'Boots':
            item_pop[i['id']] = 2 if en(i['tier']) == 'intermediate' else 1

    prompts = []

    def add(pid, text, kind, answers, pop, min_answers=MIN_ANSWERS):
        answers = list(dict.fromkeys(answers))
        if len(answers) >= min_answers:
            prompts.append({'id': pid, 'text': text, 'kind': kind, 'answers': tiers(answers, pop)})

    # --- champions
    lanes = {'top': 'Baron lane', 'jungle': 'jungle', 'mid': 'mid lane', 'adc': 'Dragon lane (ADC)', 'support': 'support'}
    for lane, label in lanes.items():
        add(f'lane-{lane}', f'Name a {label} champion', 'champion', [c['id'] for c in champs if lane in c['lanes']], lane_pop[lane])
        for rng in ('Melee', 'Ranged'):
            add(f'lane-{lane}-{rng.lower()}', f'Name a {rng.lower()} {label} champion', 'champion',
                [c['id'] for c in champs if lane in c['lanes'] and c['range'] == rng], lane_pop[lane])
    for region in sorted({r for c in champs for r in c['region']}):
        add(f'region-{region}', f'Name a champion from {region}', 'champion',
            [c['id'] for c in champs if region in c['region']], champ_pop)
    for sp in sorted({s for c in champs for s in c['species']} - {'Human', 'Creature'}):
        add(f'species-{sp}', f"Name {'an' if sp[0] in 'AEIOU' else 'a'} {sp} champion", 'champion', [c['id'] for c in champs if sp in c['species']], champ_pop)
    add('resource-manaless', "Name a champion who doesn't use mana", 'champion',
        [c['id'] for c in champs if c['resource'] != 'Mana'], champ_pop)
    for res in ('Energy', 'Fury'):
        add(f'resource-{res}', f'Name a champion who uses {res}', 'champion', [c['id'] for c in champs if c['resource'] == res], champ_pop)
    add('gender-other', 'Name a champion who is neither male nor female', 'champion',
        [c['id'] for c in champs if c['gender'] == 'Other'], champ_pop)
    # no release-year prompts: you either know them or you don't, so rarity means little
    for letter in sorted({c['name'][0] for c in champs}):
        add(f'letter-{letter}', f'Name a champion whose name starts with {letter}', 'champion',
            [c['id'] for c in champs if c['name'][0] == letter], champ_pop)
    add('name-apostrophe', 'Name a champion with an apostrophe in their name', 'champion',
        [c['id'] for c in champs if "'" in c['name']], champ_pop)
    add('name-two-words', 'Name a champion with a name of two or more words', 'champion',
        [c['id'] for c in champs if ' ' in c['name']], champ_pop)
    add('name-short', 'Name a champion with a name of 4 letters or fewer', 'champion',
        [c['id'] for c in champs if len(re.sub(r'[^A-Za-z]', '', c['name'])) <= 4], champ_pop)
    add('name-long', 'Name a champion with a name of 10 letters or more', 'champion',
        [c['id'] for c in champs if len(re.sub(r'[^A-Za-z]', '', c['name'])) >= 10], champ_pop)

    # --- items (finished items only: tier-2 boots and upgraded items)
    finished = [i for i in items if en(i['tier']) == 'upgraded' or (en(i['category']) == 'Boots' and en(i['tier']) == 'intermediate')]
    for cat, text in (('Physical', 'Name a completed Physical item'), ('Magic', 'Name a completed Magic item'),
                      ('Defense', 'Name a completed Defense item'), ('Boots', 'Name a pair of boots (not Boots of Speed)')):
        add(f'item-{cat}', text, 'item', [i['id'] for i in finished if en(i['category']) == cat], item_pop)
    stat_names = {'abilityHaste': 'Ability Haste', 'health': 'Health', 'attackDamage': 'Attack Damage',
                  'abilityPower': 'Ability Power', 'armor': 'Armor', 'attackSpeed': 'Attack Speed',
                  'magicResist': 'Magic Resist', 'criticalRate': 'Critical Strike', 'manaRegen': 'Mana Regen',
                  'mana': 'Mana', 'armorPen': 'Armor Penetration', 'armorPenPercent': 'Armor Penetration',
                  'healShieldPower': 'Heal & Shield Power', 'lifeSteal': 'Life Steal', 'magicPen': 'Magic Penetration',
                  'magicPenPercent': 'Magic Penetration', 'moveSpeed': 'Movement Speed', 'moveSpeedPercent': 'Movement Speed'}
    by_stat = collections.defaultdict(list)
    for i in finished:
        if en(i['category']) == 'Boots':
            continue
        for k in i['numeric_stats']:
            if k in stat_names:
                by_stat[stat_names[k]].append(i['id'])
    for stat, ids in sorted(by_stat.items()):
        add(f'item-stat-{stat}', f'Name a completed item that gives {stat}', 'item', ids, item_pop)
    add('item-price-3000', 'Name an item that costs 3000 gold or more', 'item',
        [i['id'] for i in finished if int(i['price'] or 0) >= 3000], item_pop)
    names = {i['id']: en(i['name']) for i in items}
    for comp in sorted({c for i in items for c in i['components']}):
        users = [i['id'] for i in finished if comp in i['components']]
        if en(next(i for i in items if i['id'] == comp)['tier']) != 'basic':
            add(f'item-from-{comp}', f'Name a completed item built from {names[comp]}', 'item', users, item_pop)

    # --- kit traits (curated once by reading all ability text; edit kit_traits.json to fix)
    for key, t in json.load(open('scripts/kit_traits.json')).items():
        if not t.get('disabled'):
            add(f'kit-{key}', t['text'], 'champion', t['champions'], champ_pop, t.get('min_answers', MIN_ANSWERS))

    # --- skin lines
    lines = skin_lines()
    for line, champ_names in sorted(lines.items()):
        ids = [c['id'] for c in champs if c['name'] in champ_names]
        add(f'skin-{line}', f'Name a champion with a {line} skin', 'champion', ids, champ_pop)
    line_id = lambda l: re.sub(r'[^a-z0-9]+', '-', l.lower()).strip('-')
    # ponytail: bigger skin lines count as better known
    add('skinline', 'Name a Wild Rift skin line', 'skinline', [line_id(l) for l in lines],
        {line_id(l): len(v) for l, v in lines.items()})

    # --- runes & spells
    add('rune-keystone', 'Name a keystone rune', 'rune', [r['id'] for r in runes if en(r['category']) == 'Keystone'], rune_pop)
    for tree in sorted({en(r['category']) for r in runes} - {'Keystone'}):
        add(f'rune-{tree}', f'Name a {tree} rune (not a keystone)', 'rune',
            [r['id'] for r in runes if en(r['category']) == tree], rune_pop)
    spell_pop = {'flash': 9, 'ignite': 8, 'smite': 7, 'heal': 6, 'exhaust': 5, 'barrier': 4, 'ghost': 3, 'teleport': 2, 'cleanse': 1}
    add('spells', 'Name a summoner spell', 'spell', [s['id'] for s in spells], spell_pop)  # ponytail: hand-ranked, no pick data

    # --- entity names + aliases, for answer matching
    def entity(id_, name):
        return {'name': name, 'aliases': NICKNAMES.get(id_, [])}
    entities = {
        'champion': {c['id']: entity(c['id'], c['name']) for c in champs},
        'item': {i['id']: entity(i['id'], en(i['name'])) for i in items},
        'rune': {r['id']: entity(r['id'], en(r['name'])) for r in runes},
        'spell': {s['id']: entity(s['id'], en(s['name'])) for s in spells},
        'skinline': {line_id(l): {'name': l, 'aliases': SKINLINE_ALIASES.get(l, [])} for l in lines},
    }
    missing = [i for p in prompts for i, _ in p['answers'] if i not in entities[p['kind']]]
    assert not missing, missing

    json.dump({'points': POINTS, 'entities': entities, 'prompts': prompts}, open('src/prompts.json', 'w'), separators=(',', ':'))
    print(len(prompts), 'prompts:', collections.Counter(p['kind'] for p in prompts))


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)) + '/..')
    main()
