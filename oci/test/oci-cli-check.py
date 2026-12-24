import json,sys,re,click
from oci_cli import cli as c, dynamic_loader
from oci_cli.cli_root import cli
dynamic_loader.load_all_services()
n=0;bad=[]
for line in open('/tmp/ocitf/argv.jsonl'):
    argv=json.loads(line);n+=1;cmd=cli;i=0
    while isinstance(cmd,click.Group):
        nxt=cmd.commands.get(argv[i]) if i<len(argv) else None
        if nxt is None: bad.append(('no command',' '.join(argv[:i+1])));cmd=None;break
        cmd=nxt;i+=1
    if cmd is None: continue
    name=' '.join(argv[:i]);opts={o:p for p in cmd.params for o in p.opts};glob={'--query','--raw-output','--region','--profile','--output'}
    args=argv[i:];seen=set();j=0
    while j<len(args):
        a=args[j]
        if a in glob: j+=1 if a=='--raw-output' else 2;continue
        if a not in opts: bad.append((name,'unknown flag '+a));j+=1;continue
        p=opts[a];seen.add(p.name)
        if p.is_flag: j+=1;continue
        v=args[j+1] if j+1<len(args) else None
        t=p.type
        if v is None or (v.startswith('--')): bad.append((name,'missing value '+a))
        elif isinstance(t,click.Choice) or 'Choice' in type(t).__name__:
            ch=[str(x).lower() for x in t.choices]
            if v.lower() not in ch: bad.append((name,a+' bad choice '+v+' of '+str(t.choices)[:300]))
        elif v[:1] in '[{':
            try: json.loads(v)
            except Exception as e: bad.append((name,a+' bad json '+str(e)))
        j+=2
    for p in cmd.params:
        req=p.required or ('[required]' in (getattr(p,'help','') or ''))
        if req and p.name not in seen: bad.append((name,'missing required '+p.opts[0]))
print(sys.argv[1],'cli commands',n,'problems',sorted(set(bad)))
