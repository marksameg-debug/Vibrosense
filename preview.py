from sender import replay, ROOT
import itertools, json
events = list(replay('SIMULATED'))
(ROOT.parent/'app'/'preview.json').write_text(json.dumps(events,ensure_ascii=False), encoding='utf8')
print(set(e['prediction'] for e in events))
