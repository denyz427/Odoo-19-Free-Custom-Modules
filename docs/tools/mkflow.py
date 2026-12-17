"""Turns diagrams/src/<name>.py (a Python literal dict) into diagrams/<name>.en.dot.

Keys: nodes [(id, style, {'en': label})] with style a STYLES key; edges [(a, b, {'en': label} or None,
optional attrs)]; clusters [({'en': label}, [ids], fillcolor)]; optional rankdir, same_rank, fontsize,
nodesep, ranksep.
"""
import ast, os, sys

SP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STYLES = {
    'start': 'shape=box, style="rounded,filled", fillcolor="#E2EFDA", color="#548235"',
    'box': 'shape=box, style="rounded,filled", fillcolor="#DDEBF7", color="#2E75B6"',
    'dec': 'shape=diamond, style="filled", fillcolor="#FFF2CC", color="#BF8F00"',
    'end': 'shape=box, style="rounded,filled", fillcolor="#EDEDED", color="#7F7F7F"',
    'warn': 'shape=box, style="rounded,filled", fillcolor="#FBE5E5", color="#C00000"',
    'note': 'shape=note, style="filled", fillcolor="#FFFDE7", color="#A6A6A6"',
    'data': 'shape=cylinder, style="filled", fillcolor="#EDE2F6", color="#7030A0"',
    'ext': 'shape=box, style="filled,dashed", fillcolor="#F2F2F2", color="#7F7F7F"',
    'grp': 'shape=box, style="filled", fillcolor="#FCE4D6", color="#C55A11"',
}


def esc(s):
    return s.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n')


def build(spec, lang):
    out = ['digraph G {',
           '  graph [fontname="Carlito", bgcolor="white", pad="0.25", nodesep="%s", ranksep="%s", rankdir=%s, newrank=true];' % (
               spec.get('nodesep', 0.35), spec.get('ranksep', 0.4), spec.get('rankdir', 'TB')),
           '  node [fontname="Carlito", fontsize=%s, margin="0.15,0.07"];' % spec.get('fontsize', 12),
           '  edge [fontname="Carlito", fontsize=%s, color="#595959", arrowsize=0.8];' % (spec.get('fontsize', 12) - 1)]
    in_cluster = set()
    for i, (label, ids, color) in enumerate(spec.get('clusters', [])):
        out.append('  subgraph cluster_%d { label="%s"; style="rounded,filled"; fillcolor="%s"; color="#BFBFBF"; fontsize=13; fontname="Carlito Bold";' % (
            i, esc(label[lang]), color or '#F7F7F7'))
        for nid in ids:
            in_cluster.add(nid)
            out.append('    %s;' % nid)
        out.append('  }')
    for nid, style, label in spec['nodes']:
        out.append('  %s [label="%s", %s];' % (nid, esc(label[lang]), STYLES[style]))
    for e in spec.get('edges', []):
        a, b = e[0], e[1]
        lab = e[2][lang] if len(e) > 2 and e[2] else None
        extra = e[3] if len(e) > 3 else {}
        attrs = []
        if lab:
            attrs.append('label="%s"' % esc(lab))
        for k, v in extra.items():
            attrs.append('%s="%s"' % (k, v))
        out.append('  %s -> %s%s;' % (a, b, (' [' + ', '.join(attrs) + ']') if attrs else ''))
    for r in spec.get('same_rank', []):
        out.append('  { rank=same; %s }' % '; '.join(r))
    out.append('}')
    return '\n'.join(out)


for name in sys.argv[1:]:
    spec = ast.literal_eval(open(os.path.join(SP, 'diagrams', 'src', name + '.py'), encoding='utf-8').read())
    for lang in ('en',):
        with open(os.path.join(SP, 'diagrams', '%s.%s.dot' % (name, lang)), 'w', encoding='utf-8') as f:
            f.write(build(spec, lang))
    print('spec ok', name)
