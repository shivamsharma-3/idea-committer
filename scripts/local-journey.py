"""Run with Python 3 + Playwright after a local Next build. No live credentials."""
import base64
import datetime
import json
import os
import queue
import re
import secrets
import sys
import socket
import subprocess
import threading
import tempfile
import time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

if not __debug__:
    raise RuntimeError('Run with assertions enabled.')

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
HOST = '127.0.0.1'
SCHEMA = 'qa_' + secrets.token_hex(8)
KEY = (Path(os.environ['LOCALAPPDATA']) / 'IdeaCommitter/db.key').read_text().strip()
assert re.fullmatch('[A-F0-9]{64}', KEY)
DB = f'postgresql://idea_local:{KEY}@{HOST}:54329/postgres?schema={SCHEMA}'
CRON, ADMIN = secrets.token_hex(30), secrets.token_hex(30)
MAIL = queue.Queue()
audit_failures = []

def audit_screen(page, label):
    if os.environ.get('IDEA_QA_FLOW_SHOTS')=='1' and label in {'first-day','pace','pace-mobile','summary','plan','campaign-strategy','week'}:
        assert page.url.startswith('http://127.0.0.1:')
        page.evaluate('document.fonts.ready')
        directory=Path(os.environ['LOCALAPPDATA'])/'IdeaCommitter'
        page.screenshot(path=directory/f'flow-{label}.png',animations='disabled',full_page=False)
    if os.environ.get('IDEA_QA_ACCESSIBILITY') == '1':
        from local_accessibility import audit
        audit_failures.extend(audit(page,label))

STOP = queue.Queue()
UNDO = queue.Queue()
WATCH = queue.Queue()
TITLES = ['Interview a tutor', 'Write the lesson brief', 'Outline a practice worksheet',
          'Prepare the sample lesson', 'Publish the first lesson', 'Invite two tutors', 'Report initial feedback']


class Fixture(BaseHTTPRequestHandler):
    """A loopback OpenAI-compatible planner. Other calls exercise model fallback paths."""
    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.path == '/v1/chat/completions'
        messages = json.loads(self.rfile.read(int(self.headers['Content-Length'])))['messages']
        prompt = '\n'.join(m['content'] for m in messages)
        result = {}
        if 'content safety classifier' in prompt and 'QA guard unavailable' not in prompt:
            result = dict(violation=0,categories=[])
        if 'You suggest concrete, buildable business ideas' in prompt:
            result = dict(ideas=[dict(name=t, description='Create reusable teaching material for music tutors.',
                                     validation='This is a simulated idea for a local integration test.',
                                     whyThisFits='A tutor can create this in the time available.',
                                     upfrontCost='FREE', firstStep='Write one sample lesson.') for t in TITLES[:3]])
            result['ideas'].append({**result['ideas'][0], 'name':'Paid example', 'upfrontCost':'OVER_200'})
        if 'Produce only the SKELETON' in prompt:
            result = dict(totalDays=7, titles=TITLES, rationale='Test one week of practical work with local tutors.')
        if 'WRITE ONLY DAYS' in prompt:
            result = dict(tasks=[dict(taskTitle=t, taskDescription=t + ' and record the decisions in a concise report.',
                                      deliverable='Write down at least 20 words of findings.', proofKind='DOCUMENT',
                                      toolPaid='Paid example', aiRecommended='PAID',
                                      checks=[dict(type='min_words', count=20)], estimatedHours=0.5) for t in TITLES])
            result['tasks'][2].update(
                taskDescription='1. Pick one sticking point from your tutor interviews. '
                                '2. Draft a five-minute exercise that targets it. '
                                '3. Add a self-check students can use before their next lesson.',
                whyThisTask='A short exercise gives tutors something they can try with a student before you publish the full lesson.',
                deliverable='A worksheet outline with one practice goal, a short exercise and a way for the student to check their progress.')
        data = json.dumps(dict(choices=[dict(message=dict(role='assistant', content=json.dumps(result)),
                                            finish_reason='stop', index=0)])).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def node(*args, text=None, cwd=ROOT):
    p = subprocess.run(['node', *args], input=text, env=env, cwd=cwd, capture_output=True, encoding='utf8')
    if p.returncode:
        message = p.stderr.replace(KEY, '[local]')
        for name,value in env.items():
            if value and re.search('TOKEN|PASSWORD|SECRET|KEY|DATABASE_URL|DIRECT_URL',name):
                message=message.replace(value,'[redacted]')
        if 'scripts/check-public-assets.mjs' in args:
            message = 'Public artifact check failed. '+p.stdout
        raise RuntimeError(message[-700:])
    return p.stdout.strip()


def query(code):
    js = """
    const url = new URL(process.env.DATABASE_URL);
    if(url.host!=='127.0.0.1:54329'||!/^qa_[a-f0-9]{16}$/.test(url.searchParams.get('schema'))) throw Error('QA only');
    const db = new (require('@prisma/client').PrismaClient)({datasourceUrl:url.href});
    (async()=>{ %s })().then(x=>console.log(JSON.stringify(x??null))).finally(()=>db.$disconnect())
    """ % code
    return json.loads(node('-', text=js))


def capture(proc):
    for line in proc.stdout:
        match = re.search(re.escape(BASE)+r'/api/l2/verify/[A-Za-z0-9_-]+', line)
        if match:
            MAIL.put(match[0])
        undo = re.search(re.escape(BASE)+r'/api/l2/sprint/quit/undo/[A-Za-z0-9_-]+', line)
        if undo:
            UNDO.put(undo[0])
        watch = re.search(re.escape(BASE)+r'/watch/[A-Za-z0-9_-]+',line)
        if watch:
            WATCH.put(watch[0])
        if line.startswith('Stop daily task emails: '):
            STOP.put(line.split(': ',1)[1].strip())
        if 'Error:' in line:
            print('Local server error', line.split('Error:')[0][:50], flush=True)


def browser_failure(exc):
    # Preserve the exception class and a diagnostic prefix, never credentials or links.
    line=str(exc).splitlines()[0] if str(exc) else type(exc).__name__
    line=re.sub(r'https?://\S+|[\w.-]+@[\w.-]+|[\w-]{22,}', '[redacted]', line)
    return line[:150]

def migration_drill():
    # Temporary tables shadow the application tables for just this transaction.
    # Rehearse the actual statements against a minimal pre-upgrade fixture twice.
    assert query("""
        const assert = require('node:assert/strict');
        const ddl = require('node:fs').readFileSync('prisma/phase10-score-owner.sql', 'utf8')
          .replace(/^--.*$/gm, '').split(';').map(s=>s.trim()).filter(Boolean);
        assert.equal(ddl.shift(), 'BEGIN');
        assert.equal(ddl.pop(), 'COMMIT');
        assert.equal(ddl.length, 3);
        return db.$transaction(async tx => {
          const run = sql => tx.$executeRawUnsafe(sql);
          await run('SET LOCAL search_path TO pg_temp');
          await run('CREATE TEMP TABLE "User" (id text PRIMARY KEY) ON COMMIT DROP');
          await run('CREATE TEMP TABLE "L1Score" (id text PRIMARY KEY, "createdAt" timestamp) ON COMMIT DROP');
          await run(`INSERT INTO "L1Score" VALUES ('legacy',now())`);
          await run('SAVEPOINT before_upgrade');
          for(const sql of ddl) await run(sql);
          await run('ROLLBACK TO SAVEPOINT before_upgrade');
          const rows=await tx.$queryRawUnsafe('SELECT * FROM "L1Score"');
          assert.equal(rows.length,1);
          assert.equal(rows[0].id,'legacy');
          assert.ok(!('userId' in rows[0]));
          for(const sql of ddl) await run(sql);
          await run(`INSERT INTO "User" VALUES ('tester')`);
          await run(`INSERT INTO "L1Score" VALUES ('new',now(),'tester')`);
          await run(`DELETE FROM "User" WHERE id='tester'`);
          const after=await tx.$queryRawUnsafe('SELECT id,"userId" FROM "L1Score"');
          assert.deepEqual(after,[{id:'legacy',userId:null}]);
          return true;
        })
    """)
    print('PASS score schema upgrade, transaction rollback, reapplication and owned-score cascade',flush=True)

def rehearsal_test(browser):
    """Real HTTPS and cookies, isolated fixtures, ephemeral gate, no remote delivery."""
    assert BASE.startswith('https://127.0.0.1:')
    ctx=browser.new_context(ignore_https_errors=True)
    api=ctx.request
    auth='Basic '+base64.b64encode(('tester:'+env['STAGING_ACCESS_KEY']).encode()).decode()
    headers={'Authorization':auth}
    for path in ['/','/ideas','/api/account/export','/api/l2/verify/sample','/robots.txt','/_next/static/sample.js']:
        r=api.get(BASE+path,max_redirects=0)
        assert r.status==401 and 'no-store' in r.headers['cache-control'],(path,r.status)
        assert 'noindex' in r.headers['x-robots-tag']
    assert api.get(BASE+'/',headers={'Authorization':'Basic dGVzdDpiYWQ='}).status==401
    for path in ['/api/admin/users','/admin','/api/cron/research']:
        assert api.get(BASE+path,headers=headers).status==404
    r=api.get(BASE+'/',headers=headers)
    assert r.status==200 and 'noindex' in r.headers['x-robots-tag'] and 'no-store' in r.headers['cache-control'],(r.status,r.headers.get('cache-control'))
    assert api.get(BASE+'/api/account/export',headers=headers).status==401
    if json.loads((app_root/'.next/required-server-files.json').read_text(encoding='utf8'))['config'].get('env',{}).get('IDEA_PRIVATE_BUILD')=='1':
        from verify_private_host import verify_entry
        verify_entry(browser,BASE,env['STAGING_ACCESS_KEY'],local=True)
    print('PASS HTTPS staging access, private headers, admin and research isolation',flush=True)
    data=dict(email='outside@example.invalid',consentToCheckins=True,intent='returning',returnPath='/account')
    endpoint=BASE+'/api/l2/register'
    assert api.post(endpoint,headers=headers,data=data).status==403
    assert query('return db.user.count()')==0
    data['email']=env['STAGING_TESTERS']
    assert api.post(endpoint,headers=headers,data=data).status==200
    link=MAIL.get(timeout=5)
    assert link.startswith(BASE+'/api/l2/verify/')
    assert api.get(link).status==401
    assert api.get(link,headers=headers).status==200
    assert api.post(link,headers=headers,max_redirects=0).status==303
    assert api.get(BASE+'/api/account/export',headers=headers).status==200
    assert api.get(BASE+'/api/account/export').status==401
    session=next(c for c in ctx.cookies() if c['name']=='ic_session')
    assert session['secure'] and session['httpOnly'] and session['sameSite']=='Lax'
    print('PASS tester restriction, private confirmation link, secure session and account boundary',flush=True)
    for job in ['checkins','lifecycle']:
        url=BASE+'/api/cron/'+job
        assert api.get(url,headers=headers).status==401
        for _ in range(2):
            assert api.get(url,headers={'Authorization':'Bearer '+CRON}).status==200
    print('PASS scheduler authentication and repeated isolated sweeps',flush=True)
    ctx.close()
    node('--import','tsx','-e',"""
        const assert=require('node:assert/strict');
        const {prisma}=require('./src/lib/prisma.ts');
        const {runSelfHarmProtocol}=require('./src/lib/moderation.ts');
        const {sendEmail}=require('./src/lib/email/client.ts');
        const {verifyProof}=require('./src/lib/verify.ts');
        (async()=>{
          const pool=await Promise.all(Array.from({length:40},()=>
            prisma.$queryRawUnsafe('SELECT pg_backend_pid() AS pid FROM pg_sleep(0.05)')));
          assert.ok(new Set(pool.flat().map(item=>item.pid)).size<=5);
          const member=await prisma.user.findFirst();
          const alert=process.env.SAFETY_ALERT_EMAILS;
          async function check(recipient,capture,accepted) {
            process.env.SAFETY_ALERT_EMAILS=recipient;
            process.env.IDEA_LOCAL_CAPTURE_MAIL=capture;
            const r=await runSelfHarmProtocol({userId:member.id,categories:['rehearsal']});
            assert.ok(r.incidentId);
            const item=await prisma.safetyIncident.findUniqueOrThrow({where:{id:r.incidentId}});
            assert.equal(Boolean(item.notifiedAt),accepted);
          }
          await check('', '1', false);
          await check(alert, '', false);
          await check(alert, '1', true);
          assert.equal(await prisma.emailEvent.count({where:{kind:'safety_alert',providerId:'dev-console'}}),1);
          const blocked=await sendEmail({to:'outside@example.invalid',kind:'partner_invite',idempotencyKey:'test'});
          assert.equal(blocked.status,'failed');
          const result=await verifyProof([{type:'page_loads'}],{url:'https://example.invalid/'});
          assert.equal(result.verdict,'undecided');
        })().finally(()=>prisma.$disconnect());
    """)
    print('PASS database pool ceiling, missing, failed and captured safety alerts, mail restrictions and proof isolation',flush=True)

def admin_test(browser):
    """Only the disposable QA schema. Never put the generated admin secret in a URL or image."""
    assert query("return db.user.count()")==0
    node('--import','tsx','-e',"""
        const {windowFor,bucketSkeleton}=require('./src/lib/range.ts');
        const assert=require('node:assert/strict');
        const now=new Date('2026-01-01T01:59:15Z');
        const hours=bucketSkeleton(windowFor('24h',now),now);
        assert.equal(hours.length,24);
        assert.equal(hours.at(-1),'2026-01-01T01');
        assert.equal(hours[0],'2025-12-31T02');
        assert.equal(windowFor('7d',now).since.toISOString(),'2025-12-26T00:00:00.000Z');
    """)
    seed=query("""
      const now=Date.now(), day=86400000;
      const accounts=await db.user.createManyAndReturn({
        data:Array.from({length:32},(_,i)=>({
          email:String.fromCharCode(97+i%26)+'demo'+i+'@example.invalid',
          createdAt:new Date(now-(i%7)*day-5000),lastActiveAt:new Date(now-(i%4)*day)
        }))
      });
      const sprints=[];
      for(let i=0;i<22;i++){
        const owner=accounts[i],createdAt=owner.createdAt;
        const status=['ACTIVE','ACTIVE','COMPLETED','PAUSED','QUIT','INCOMPLETE'][i%6];
        const sprint=await db.sprint.create({data:{
          userId:owner.id,status,createdAt,currentDay:3,totalDuration:7,
          commitment:'Private fixture commitment',reviewOpenedAt:i===0?createdAt:null,
          completedAt:['INCOMPLETE','COMPLETED'].includes(status)?createdAt:null,
          quitAt:status==='QUIT'?createdAt:null,
          plan:{create:{pace:'SLOW',totalTasks:7,plan:{}}}
        },include:{plan:true}});
        sprints.push(sprint);
        await db.analyticsEvent.create({data:{name:'l2_sprint_launched',createdAt,sprintId:sprint.id,userId:owner.id,props:{note:'Private event detail',dayNumber:3}}});
        if(i<17){
          await db.executionTask.createMany({data:Array.from({length:status==='COMPLETED'?7:3},(_,k)=>{
            const state=status==='COMPLETED'||k===0||(k===1&&i<11)?'COMPLETED':status==='QUIT'?'MISSED':'OVERRIDDEN';
            return {sprintId:sprint.id,planId:sprint.plan.id,dayNumber:k+1,phase:'HONEYMOON',
              taskTitle:'Private task',taskDescription:'Private instructions',deliverable:'Private proof',
              status:state,completedAt:state!=='MISSED'?createdAt:null,missedAt:state==='MISSED'?createdAt:null};
          })});
        }
      }
      const visitorRows=[];
      for(const [idx,count] of [54,79,62,115,93,141,108].entries()){
        const createdAt=new Date(now-(6-idx)*day);
        await db.pageVisit.create({data:{day:createdAt.toISOString().slice(0,10),hour:createdAt.getUTCHours(),path:['/','/ideas','/begin'][idx%3],source:['direct','news.example','community.example'][idx%3],count}});
        for(let i=0;i<count;i++)visitorRows.push({visitorId:'fixture-'+(i%90),country:['US','IN','GB','IN'][i%4],path:'/',createdAt,lastSeenAt:createdAt,device:i%3?'Desktop':'Mobile',browser:'Chrome',os:'Linux'});
      }
      await db.visitorSession.createMany({data:visitorRows});
      await db.visitorSession.create({data:{visitorId:'developer',country:'Local',path:'/'}});
      const flag=await db.moderationFlag.create({data:{subjectType:'wall',subjectId:sprints[0].id,categories:['public review'],excerpt:'Synthetic held entry'}});
      const incident=await db.safetyIncident.create({data:{userId:accounts[8].id,categories:['test']}});
      await db.emailEvent.create({data:{kind:'daily_task',idempotencyKey:'local',providerId:'dev-console',sentAt:new Date()}});
      return {id:accounts[0].id,email:accounts[0].email,flag:flag.id,incident:incident.id,proofs:await db.executionTask.count({where:{status:'COMPLETED'}})};
    """)
    ctx=browser.new_context(reduced_motion='reduce')
    ctx.set_default_timeout(8000)
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') else r.abort())
    page=ctx.new_page()
    api=ctx.request
    errors=[]
    page.on('pageerror',lambda e:errors.append(browser_failure(e)))
    def shot(label):
        for width,theme in [(320,'dark'),(390,'light'),(1360,'light'),(1024,'dark')]:
            page.set_viewport_size({'width':width,'height':920})
            if page.locator('html.dark').count()!=int(theme=='dark'):
                page.get_by_role('button',name=f'Switch to {theme} theme').click()
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(100)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(label,width)
            if width in (320,390):
                audit_screen(page,'admin-'+label)
            if os.environ.get('IDEA_QA_PREVIEWS')=='1':
                directory=Path(os.environ['LOCALAPPDATA'])/'IdeaCommitter'
                page.screenshot(path=directory/f'admin-{label}-{width}.png',full_page=True,animations='disabled')
        page.set_viewport_size({'width':1280,'height':820})
        page.get_by_role('button',name='Switch to light theme').click()
    def click(text):
        page.locator('main').get_by_text(text,exact=True).first.click()
    def tab(text):
        page.get_by_role('navigation',name='Admin sections').get_by_role('link',name=text,exact=True).click()
        page.get_by_role('heading',name=text,exact=True,level=1).wait_for()
        page.wait_for_timeout(300)
    user=BASE+'/api/admin/users/'+seed['id']
    users=BASE+'/api/admin/users'
    assert api.get(user).status==api.patch(user,data={}).status==api.post(users,data={}).status==401
    assert api.delete(user).status==api.delete(user+'/sprint').status==401
    assert api.post(BASE+'/api/admin/session',data={'token':'incorrect-qa-token'}).status==401
    page.goto(BASE+'/admin')
    page.wait_for_timeout(350)
    page.locator('#admin-token').fill(ADMIN)
    click('Sign in')
    page.get_by_role('heading',name='Dashboard',exact=True).wait_for()
    if '--admin-preview' in sys.argv:
        print('Synthetic admin preview. Close its window to discard the temporary database.',flush=True)
        page.wait_for_event('close',timeout=0)
        return
    assert seed['id'] not in page.content() and seed['email'] not in page.content()
    assert 'Private event detail' not in page.content() and 'Synthetic held entry' not in page.content()
    metrics=BASE+'/api/admin/metrics?range='
    for range_,size in [('24h',24),('7d',7),('30d',30),('90d',90),('all',365)]:
        result=api.get(metrics+range_)
        assert result.status==200 and 'no-store' in result.headers['cache-control']
        m=result.json()
        assert m['range']==range_ and len(m['series']['views'])==size
        for a,b in [('views','views'),('signups','newUsers'),('sprints','newSprints')]:
            assert sum(i['value'] for i in m['series'][a])==m['acquisition'][b]
        assert sum(i['value'] for i in m['series']['deliverables'])==m['operations']['proofs']
        assert 'Private event detail' not in result.text()
    assert m['operations']['mail']['simulated']==1 and m['operations']['mail']['sent']==0
    assert m['operations']['proofs']==seed['proofs'] and m['engagement']['tasksMissed']==0
    assert m['visitors']['totalVisits']==m['acquisition']['views']==652
    assert m['operations']['activated']==22 and m['operations']['firstProof']==17
    shot('overview')
    page.get_by_role('button',name='Tasks proved',exact=False).first.click()
    page.get_by_role('slider',name='Inspect Tasks proved').press('ArrowLeft')
    click('24h')
    page.wait_for_url('**/admin?range=24h')
    page.wait_for_timeout(300)
    assert page.get_by_text('Metrics JSON').get_attribute('href').endswith('range=24h')
    with page.expect_download() as download:
        click('Download chart CSV')
    csv=download.value.path().read_text()
    assert len(csv.splitlines())==25 and '@' not in csv
    print('PASS admin login, UTC windows, totals, cohort, chart selection, CSV and data minimization',flush=True)
    tab('Visitors')
    shot('visitors')
    tab('Events')
    page.get_by_label('Event type').select_option('l2_sprint_launched')
    page.wait_for_url('**/*event=l2_sprint_launched')
    shot('events')
    tab('Users')
    assert api.get(users+'?limit=-1').status==400
    assert seed['email'] not in api.get(users).text()
    assert api.get(user).json()['email']==seed['email']
    click('Load more users')
    page.get_by_text('32 of 32 accounts').wait_for()
    page.get_by_label('Filter users').select_option('review')
    page.get_by_text('1 of 1 accounts',exact=True).wait_for()
    page.get_by_text(seed['id'][:8],exact=True).click()
    assert '2 proved · 1 skipped · 0 missed' in page.locator('main').inner_text()
    shot('users')
    click('Reveal email')
    page.get_by_text(seed['email'],exact=True).wait_for()
    click('Hide email')
    click('Delete sprint')
    assert page.get_by_role('button',name='Confirm delete sprint').is_disabled()
    click('Cancel')
    member=browser.new_context()
    export=BASE+'/api/account/export'
    def request_link(intent):
        response=member.request.post(BASE+'/api/l2/register',data=dict(
            email=seed['email'],consentToCheckins=True,intent=intent))
        assert response.status==200
        link=MAIL.get(timeout=5)
        assert link.startswith(BASE+'/api/l2/verify/')
        return link
    member.request.post(request_link('sprint'),max_redirects=0)
    assert member.request.get(export).status==200
    outstanding=request_link('get_users')
    click('Restrict access')
    click('Confirm restrict access')
    page.get_by_text('Access restricted.',exact=False).wait_for()
    assert member.request.get(export).status==401
    assert api.patch(user,data=dict(version=1,action='restore')).status==409
    assert api.delete(user+'/sprint',data=dict(sprintId=seed['id'],confirm='DELETE',updatedAt='2020-01-01T00:00:00.000Z')).status==409
    assert api.delete(user,data=dict(userId=seed['flag'],confirm='DELETE',version=2)).status==409
    assert api.patch(user,data=dict(version=2,action='restore')).status==200
    assert member.request.get(export).status==401
    member.request.post(outstanding,max_redirects=0)
    assert member.request.get(export).status==401
    member.request.post(request_link('returning'),max_redirects=0)
    assert member.request.get(export).status==200
    assert api.patch(user,data=dict(version=3,action='revoke')).status==200
    assert member.request.get(export).status==401
    member.close()
    click('Reset')
    page.get_by_label('Email or user ID').fill(seed['email'])
    click('Search')
    page.get_by_text('Search applied',exact=False).wait_for()
    assert seed['email'] not in page.url and 'Private proof' not in page.content()
    print('PASS directory pagination, masked search, restrictions, session revocation and stale target protection',flush=True)
    tab('Moderation')
    shot('queue')
    flagged=BASE+'/api/admin/flagged'
    assert api.post(flagged,data=dict(kind='incident',id=seed['incident'],action='approve')).status==400
    decision=dict(kind='incident',id=seed['incident'],action='resolve')
    page.once('dialog',lambda d:d.accept())
    click('Mark handled')
    page.get_by_text('Safety incident ·',exact=False).first.wait_for(state='hidden')
    assert api.post(flagged,data=decision).status==409
    click('Sign out')
    page.locator('#admin-token').wait_for()
    assert api.get(metrics+'7d').status==401 and api.get(user).status==401
    assert not errors,errors
    ctx.close()
    print('PASS moderation decisions, replay protection, responsive layouts and admin sign-out',flush=True)


def test(browser):
    ctx = browser.new_context(reduced_motion='reduce')
    ctx.set_default_timeout(8000)
    ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE + '/') else r.abort())
    page = ctx.new_page()
    issues = []
    routes = {'/'+f.parent.relative_to('src/app').as_posix() for f in Path('src/app/api').rglob('route.ts')}
    exercised = set()

    def record(path):
        clean = path.split('?')[0]
        for name in routes:
            if re.fullmatch(re.sub(r'\[\w+\]', '[^/]+', name), clean):
                exercised.add(name)

    page.on('response', lambda r: record(r.url.removeprefix(BASE)) if r.status<400 else None)
    def report_error(error):
        # Use only known static routes. Sign-in links contain one-time tokens.
        path = page.url.removeprefix(BASE).split('?')[0].split('#')[0]
        route = path if re.fullmatch(r'/[a-z/-]{0,25}', path) else '[dynamic]'
        failure = f'{route} {browser_failure(error)}'
        issues.append(failure)
        print('Browser error', failure, flush=True)
    page.on('pageerror', report_error)
    api = ctx.request

    def req(path, data=None, status=200, cron=False, method=None):
        assert path.startswith('/')
        r = api.fetch(BASE+path, method=method or ('GET' if data is None else 'POST'), data=data,
                      headers={'Authorization': 'Bearer '+CRON} if cron else {}, max_redirects=0)
        assert r.status == status, (path, r.status, r.text()[:120])
        record(path)
        return r.json()

    def visit(path):
        assert page.goto(BASE+path).status == 200
        page.locator('main').wait_for()
        # The theme control is mounted after hydration. Also wait for the streamed page.
        page.get_by_role('button',name=re.compile('Switch to (light|dark) theme')).first.wait_for()
        page.wait_for_function("document.querySelector('main')?.innerText.trim().length > 0 && !/^Loading[.…]*$/.test(document.querySelector('main').innerText.trim())")
        page.evaluate('document.fonts.ready')
        assert page.url.startswith(BASE+path.split('?')[0]), (path, page.url.split('?')[0])
        assert 'Something went wrong' not in page.locator('main').inner_text()

    def click(label):
        page.locator('main').get_by_text(label, exact=True).first.click()

    def capture_preview(name):
        if os.environ.get('IDEA_QA_PREVIEWS') != '1':
            return
        assert page.url.startswith(BASE+'/') and BASE.startswith('http://127.0.0.1:')
        directory = Path(os.environ['LOCALAPPDATA'])/'IdeaCommitter'
        for width,theme in [(320,'dark'),(390,'light'),(1360,'light'),(1024,'dark')]:
            page.set_viewport_size({'width':width,'height':940})
            if page.locator('html.dark').count() != int(theme=='dark'):
                page.get_by_role('button',name=f'Switch to {theme} theme').click()
            assert page.locator('html.dark').count() == int(theme=='dark')
            page.evaluate('document.fonts.ready')
            page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if width in (320,390):
                audit_screen(page,name)
            page.screenshot(path=directory/f'{name}-{width}.png', animations='disabled',full_page=True)
        page.set_viewport_size({'width':1280,'height':800})
        page.get_by_role('button',name='Switch to light theme').click()

    def tick():
        result=req('/api/cron/lifecycle', cron=True)
        assert not result['errors'], result
        return result

    visit('/wall')
    assert 'No public entries yet' in page.locator('main').inner_text()
    capture_preview('wall')
    click('Outside blocker')
    assert 'backup plan' in page.locator('main').inner_text()
    print('PASS empty Wall and blocker reset guide',flush=True)

    def state():
        return query('return db.sprint.findFirst({select:{status:true,currentDay:true,totalDuration:true,commitment:true,targetDays:true,dailyMinutes:true}})')

    node('--import','tsx','-e',"""
        const {taskDeadline,dueDates}=require('./src/lib/sprint.ts');
        const assert=require('node:assert/strict');
        const {reminderAt,inDeliveryWindow}=require('./src/lib/reminders.ts');
        const zone='America/New_York';
        assert.equal(reminderAt(new Date('2026-03-08T04:00:00Z'),zone,null).toISOString(),'2026-03-08T11:00:00.000Z');
        assert.equal(reminderAt(new Date('2026-11-01T03:00:00Z'),zone,480).toISOString(),'2026-11-01T13:00:00.000Z');
        const late=new Date('2026-03-08T01:30:00Z');
        assert(!inDeliveryWindow(late,late,late,zone));
        assert(!inDeliveryWindow(new Date('2026-03-08T03:01:00Z'),late,null,zone));
        const {reminderDestination}=require('./src/lib/auth-intent.ts');
        assert.equal(reminderDestination('//other.invalid'),'/notifications');
        assert.equal(reminderDestination('/dashboard?next=outside'),'/notifications');
        const custom={timezone:zone,scheduleType:'CUSTOM',customDays:[1,5],checkinMinute:540};
        assert.deepEqual(dueDates(new Date('2026-03-07T14:00:00Z'),3,custom).map(d=>d.toISOString()),
          ['2026-03-09T13:00:00.000Z','2026-03-13T13:00:00.000Z','2026-03-16T13:00:00.000Z']);
        const lateSchedule={...custom,scheduleType:'DAILY',checkinMinute:1410};
        assert.equal(dueDates(new Date('2026-03-08T04:30:00Z'),2,lateSchedule)[1].toISOString(),
          '2026-03-09T03:30:00.000Z');
        const sprint={timezone:'America/New_York',endDate:null};
        const task={dueAt:new Date('2026-03-07T14:00:00Z')};
        const monday={dueAt:new Date('2026-03-09T13:00:00Z')};
        assert.equal(taskDeadline(sprint, task, monday), monday.dueAt);
        assert.equal(taskDeadline(sprint, task).toISOString(),'2026-03-08T13:00:00.000Z');
        assert.equal(taskDeadline(sprint, {dueAt:new Date('2026-10-31T13:00:00Z')}).toISOString(),
                     '2026-11-01T14:00:00.000Z');
    """)
    print('PASS scheduled deadlines and both daylight saving transitions', flush=True)
    node('--import','tsx','-e',"""
        const {scoreChannels,recommend}=require('./src/lib/acquire/channels.ts');
        const {shortWeek}=require('./src/lib/acquire/plan.ts');
        const assert=require('node:assert/strict');
        const input={audience:'Wedding photographers',idealUsers:'Local photographers',
          problem:'Spending too much time editing photos',pricing:'FREE',stage:'NOT_LAUNCHED'};
        const scores=scoreChannels(input);
        const {primary}=recommend(scores);
        assert.equal(primary.channel,'cold_email');
        assert.equal(recommend(scores.filter(item=>item.fit<5)).primary,null);
        const week=shortWeek(primary,input);
        assert.equal(week.length,7);
        assert(week[1].description.includes(input.problem));
        assert(week[4].description.includes('Sketch'));
        const {storeWeekDraft,readWeekDraft,expireWeekDraft,clearWeekDraft}=require('./src/lib/week-draft.ts');
        let value=null;
        global.sessionStorage={getItem:()=>value,setItem:(k,v)=>value=v,removeItem:()=>value=null};
        storeWeekDraft('1','private QA');
        assert.equal(readWeekDraft('2'),'');
        storeWeekDraft('2','private QA');
        Date.now=()=>Number.MAX_SAFE_INTEGER;
        expireWeekDraft();
        assert.equal(value,null);
    """)
    print('PASS pre-launch outreach, audience match and draft expiry',flush=True)
    sample=node('--import','tsx','-e',"""
        const {dailyTaskEmail}=require('./src/lib/email/templates.ts');
        const assert=require('node:assert/strict');
        const input={userId:'synthetic',dayNumber:3,totalDays:7,phaseLabel:'Building',
          taskTitle:'Outline a practice worksheet',estimatedHours:0.5,recovery:true,
          deadline:'Sun, Dec 20, 9:00 AM GMT+5:30',webUrl:process.env.APP_URL+'/sprint/day/3',
          taskDescription:'Pick one sticking point from your tutor interviews. Draft a five-minute exercise and add a self-check students can try before the next lesson.',
          deliverable:'A worksheet outline with one practice goal, a short exercise and a way for the student to check their progress.'};
        const mail=dailyTaskEmail(input);
        const final=dailyTaskEmail({...input,recovery:false,dayNumber:7});
        for(const part of [mail.text,mail.html,final.html,final.text]){
          for(const field of [input.deliverable,input.deadline,input.webUrl,'/notifications','/api/unsubscribe?token=']){
            assert(part.includes(field));
          }
        }
        assert(mail.text.includes('Stop recovery and review emails'));
        assert(final.text.includes('Last task') && final.text.includes('Stop daily task emails'));
        assert(!dailyTaskEmail({...input,tool:'<example>',toolUrl:'javascript:bad'}).html.includes('javascript:'));
        console.log(mail.html);
    """)
    if os.environ.get('IDEA_QA_PREVIEWS')=='1':
        example=ctx.new_page()
        example.set_content(sample)
        assert 'sans-serif' in example.locator('body').evaluate('(e) => getComputedStyle(e).fontFamily')
        for width in (390,760):
            example.set_viewport_size({'width':width,'height':740})
            assert example.evaluate('document.documentElement.scrollWidth <= innerWidth')
            example.screenshot(path=Path(os.environ['LOCALAPPDATA'])/'IdeaCommitter'/f'recovery-email-{width}.png',full_page=True)
        example.close()
    print('PASS task and recovery email templates, text and HTML',flush=True)

    catalog=json.loads((ROOT/'prisma/ideas.public.json').read_text(encoding='utf8'))
    assert req('/api/ideas?limit=1')['total'] == len(catalog)
    for ordering in ('popular','easiest','fastest','newest'):
        rows=[idea['name'] for offset in range(0,len(catalog),24)
              for idea in req('/api/ideas?sort='+ordering+'&offset='+str(offset))['ideas']]
        assert sorted(rows)==sorted(idea['name'] for idea in catalog)
    assert req('/api/ideas?q=Niche%20job%20board')['total'] == 1
    for path in ['l2/plan', 'admin/metrics', 'account/export', 'cron/checkins', 'cron/research', 'cron/lifecycle']:
        req('/api/'+path, status=401)
    req('/api/l2/register', dict(email='invalid'), 400)
    print('PASS library, search, sign-in validation, protected routes', flush=True)
    generated=req('/api/ideas/ai-generate',dict(sessionId='sample-library',skills=['Writing'],dailyHours=1,
        budget='ZERO',enjoys='Teaching'))
    assert len(generated['ideas'])==3 and generated.get('preferenceId')
    assert all(item['upfrontCost']=='FREE' for item in generated['ideas'])
    assert req('/api/track/view',dict(path='/ideas'))['counted']
    assert not req('/api/track/view',dict(path='/watch/private-link'))['counted']
    assert not req('/api/track/view',dict(path='/admin'))['counted']
    assert query('return db.visitorSession.count()')==0
    req('/api/unsubscribe',{},400)
    req('/api/notifications',dict(action='snooze',hours=24),401)
    page.set_viewport_size({'width': 375, 'height': 812})
    visit('/')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.get_by_role('heading',name='Give your idea a launch date').wait_for()
    click('What counts as proof?')
    guide = page.get_by_role('region', name='Before you commit.')
    guide.get_by_text('Weekend hikes newsletter · Day 3', exact=True).wait_for()
    guide.get_by_text('Share the live signup page', exact=False).wait_for()
    click('What counts as proof?')
    sample = page.get_by_role('region', name='Sample sprint')
    page.evaluate('document.fonts.ready')
    height = sample.bounding_box()['height']
    for day in range(1, 8):
        sample.get_by_role('heading',level=3).wait_for(state='visible')
        assert f'Day {day} of 7'.lower() in sample.inner_text().lower()
        assert sample.bounding_box()['height'] == height
        sample.get_by_role('button', name='Next sample day').click()
    assert sample.get_by_role('button', name='Day 1', exact=True).get_attribute('aria-pressed') == 'true'
    click(f'Browse {len(catalog)} ideas')
    page.wait_for_url('**/ideas')
    visit('/')
    click('Get users')
    page.wait_for_url('**/get-users')
    sample_campaign = page.get_by_role('region', name='Sample campaign')
    sample_campaign.get_by_role('heading', name='Find five piano teachers').wait_for()
    capture_preview('get-users')
    req('/api/acquire/proof',{},401)
    req('/api/acquire/funnel',{},401,method='PATCH')
    click('Reach out')
    sample_campaign.locator('blockquote').filter(has_text='Hi Sam').wait_for()
    click('Follow up')
    sample_campaign.locator('blockquote').filter(has_text='two duets').wait_for()
    sample_campaign.get_by_role('button', name='Next example').click()
    sample_campaign.get_by_role('button', name='Find people', pressed=True).wait_for()
    sample_campaign.get_by_role('button', name='Previous example').click()
    sample_campaign.get_by_role('button', name='Follow up', pressed=True).wait_for()
    click('Check my funnel')
    click('Try example')
    assert page.get_by_label('Found',exact=True).input_value()=='80'
    assert not page.get_by_text('Save counts',exact=True).count()
    click('Clear')
    assert page.get_by_label('Found',exact=True).input_value()==''
    visit('/get-users')
    page.locator('main a[href="/register?intent=get-users"]').click()
    page.wait_for_url('**/register?intent=get-users')
    assert 'sprint' not in page.locator('main').inner_text().lower()
    visit('/')
    click('Start with my idea')
    page.wait_for_url('**/begin')
    assert page.get_by_role('button', name='Next', exact=True).is_disabled()
    click('Newsletter')
    assert 'weekend hikes' in page.locator('textarea').input_value()
    print('PASS mobile landing, seven sample days and all three entry paths', flush=True)
    idea = 'Launch a sample lesson library for local piano tutors'
    if '--library' in sys.argv:
        by_name = {row['name']: row['description'] for row in catalog}
        for offset in range(0, len(catalog), 24):
            for item in req(f'/api/ideas?offset={offset}')['ideas']:
                visit('/begin?idea=' + item['id'])
                assert page.locator('textarea').input_value() == item['name'] + '. ' + by_name[item['name']]
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        print('PASS every active library idea opens on mobile with its exact description', flush=True)
        visit('/')
        page.locator('main').get_by_role('link',name=f'Browse {len(catalog)} ideas').click()
        page.wait_for_url('**/ideas')
        cards=page.locator('main article')
        cards.nth(23).wait_for(state='attached')
        assert cards.count()==24
        page.get_by_role('searchbox').fill('Niche job board')
        page.get_by_text('1 idea',exact=True).wait_for()
        assert cards.count()==1
        click('Clear filters')
        page.get_by_role('button',name='Show 24 more ideas').wait_for()
        while cards.count()<len(catalog):
            count=cards.count()
            page.get_by_role('button', name=re.compile('Show [0-9]+ more ideas')).click()
            cards.nth(count).wait_for(state='attached')
        assert sorted(cards.locator('h3').all_text_contents())==sorted(x['name'] for x in catalog)
        name=cards.last.locator('h3').inner_text()
        selected=next(x for x in catalog if x['name']==name)
        idea=name+'. '+selected['description']
        cards.last.get_by_text('Build guide & sources',exact=True).click()
        assert cards.last.get_by_text('Prototype plan',exact=True).is_visible()
        assert cards.last.get_by_text('First revenue',exact=True).is_visible()
        assert cards.last.get_by_text('Upfront',exact=True).is_visible()
        page.get_by_role('button',name='Choose idea · '+name,exact=True).click()
        page.wait_for_url('**/begin?idea=*')
        page.locator('textarea').wait_for()
        selected_id=page.url.split('idea=')[-1]
        page.reload()
        assert page.locator('textarea').input_value()==idea
        print('PASS complete library, pagination, search, clear, last batch, prefill and reload',flush=True)
    else:
        page.locator('textarea').fill(idea)
    for label in ('Next','Just exploring','Next','30-60 min/day','Next','7 days'):
        click(label)
    click('Custom')
    length = page.get_by_label('Number of days')
    submit = page.get_by_role('button', name='Build my first day')
    for value in ['6', '7.5', '46', '']:
        length.fill(value)
        assert submit.is_disabled()
    length.fill('45')
    assert submit.is_enabled()
    click('7 days')
    with page.expect_response('**/api/l1/score') as response:
        click('Build my first day')
    assert response.value.status == 200
    score = response.value.json()
    assert score['commitment']['firstMove']
    page.get_by_text(score['commitment']['firstMove'], exact=True).wait_for()
    assert 'Days 6–7' in page.locator('main').inner_text()
    click('Why start here?')
    audit_screen(page,'first-day')
    assert str(score['commitment']['confidence'])+'%' in page.locator('main').inner_text()
    click('Edit answers')
    assert page.locator('textarea').input_value() == idea
    for label in ('Next','Next','Next','Build my first day'):
        click(label)
    page.get_by_text('Continue with email', exact=True).wait_for()
    assert query('return db.l1Score.count()') == 1
    fresh=browser.new_context(extra_http_headers={'x-forwarded-for':'192.0.2.25'})
    try:
        session=query('return (await db.l1Score.findFirst()).sessionId')
        denied=fresh.request.post(BASE+'/api/l2/register',data=dict(
            email='separate@example.invalid',consentToCheckins=True,scoreId=score['scoreId'],sessionId=session))
        assert denied.status==400 and denied.json()['error']=='invalid_score'
    finally:
        fresh.close()
    print('PASS custom length validation, preview, edit and reuse without rescoring', flush=True)
    click('Continue with email')
    page.wait_for_url('**/register?score=*')
    page.locator('#email').fill('journey@example.invalid')
    page.locator('#consent').click()
    with page.expect_response('**/api/l2/register') as registration:
        click('Send my link')
    assert registration.value.status == 200
    page.wait_for_function("document.activeElement?.textContent === 'Check your email'")
    audit_screen(page,'registration-sent')
    page.set_viewport_size({'width': 1280, 'height': 800})
    assert not query('return db.l1Score.count({where:{convertedToSprint:true}})')
    link = MAIL.get(timeout=5)
    page.goto(link)
    assert api.get(BASE+'/api/account/export').status==401
    assert (awaiting:=page.get_by_role('button',name='Continue and sign in')).is_visible()
    awaiting.click()
    page.wait_for_url('**/setup**')
    page.locator('main').wait_for()
    assert '/link-expired' in api.post(link,max_redirects=0).headers['location']
    draft = state()
    assert score['scoreId'] in page.url
    assert draft and draft['commitment']==idea and draft['targetDays']==7 and draft['dailyMinutes']==45, draft
    print('PASS onboarding, score, registration, console email, single-use link, draft', flush=True)
    launch = dict(commitment=idea, scheduleType='DAILY', timezone='UTC', checkinMinute=540, intensityLevel='PRIVATE')
    req('/api/l2/commitment/rewrite',dict(commitment=idea))
    req('/api/l2/sprint/draft',dict(timezone='UTC'))
    page.locator('#checkin-time').click()
    page.get_by_role('option',name='6:30 pm',exact=True).click()
    click('Next')
    with page.expect_response(lambda r: r.url.endswith('/api/l2/sprint/draft') and
                              r.request.post_data_json.get('setupStep')==5) as saved:
        click('Next')
    assert saved.value.ok
    page.reload()
    page.get_by_text('Launch my sprint',exact=True).wait_for()
    assert '6:30 pm' in page.locator('main').inner_text()
    page.get_by_role('button',name='Edit Check-ins',exact=True).click()
    page.locator('#checkin-time').click()
    page.get_by_role('option',name='9:00 am',exact=True).click()
    print('PASS check-in change, immediate navigation and reload on the review step',flush=True)
    for _ in range(4):
        page.set_viewport_size({'width':320,'height':640})
        # The setup step fades in on navigation. Check the rendered heading, including its visibility.
        heading=page.locator('main h1#setup-heading')
        heading.wait_for(state='visible')
        heading.evaluate('el => Promise.all(el.parentElement.parentElement.getAnimations().map(a => a.finished))')
        page.get_by_role('heading',level=1).wait_for(state='visible')
        audit_screen(page,'setup')
        if page.get_by_text('Launch my sprint', exact=True).is_visible():
            break
        if page.get_by_role('heading',name='Who can see your progress?').is_visible():
            click('Accountable')
            page.locator('#partnerEmail').fill('watcher@example.invalid')
        click('Next')
        page.wait_for_timeout(450)
        assert page.evaluate("document.activeElement.id==='setup-heading'")
    page.set_viewport_size({'width':1280,'height':800})
    with page.expect_response('**/api/l2/sprint/setup') as started:
        click('Launch my sprint')
    assert started.value.status==200,started.value.status
    if '--library' in sys.argv:
        assert query('return (await db.sprint.findFirst()).ideaLibraryId')==selected_id
        assert query('return (await db.l1Score.findFirst()).ideaLibraryId')==selected_id
        print('PASS selected library identity preserved through scoring, login and launch',flush=True)
    sprint=started.value.json()['sprintId']
    page.wait_for_url('**/sprint/pace')
    req('/api/l2/sprint/setup', launch, 409)
    req('/api/l2/sprint/draft',dict(sprintId=sprint,checkinMinute=30),404)
    page.locator('main summary').filter(has_text='7 days · 45 minutes a day').wait_for()
    page.locator('main summary').click()
    assert draft['commitment'] in page.locator('main details').inner_text()
    page.locator('main summary').click()
    audit_screen(page,'pace')
    assert page.locator('#hours').count() == 0
    page.locator('#experience').select_option('NO_CODE_AI')
    assert page.get_by_role('button',name='Free tools only').get_attribute('aria-pressed')=='true'
    page.set_viewport_size({'width': 320,'height': 680})
    audit_screen(page,'pace-mobile')
    page.set_viewport_size({'width':1280,'height':800})
    page.route('**/api/l2/plan/expand',lambda route: route.fulfill(status=409,json={'error':'no_plan'}))
    click('Build my plan')
    page.get_by_text('Plan paused. Your progress is saved.',exact=True).wait_for()
    assert req('/api/l2/plan')['state']=='expanding'
    page.unroute('**/api/l2/plan/expand')
    with page.expect_response('**/api/l2/plan/expand',timeout=18000) as expanded:
        if '--library' in sys.argv:
            page.goto(BASE+'/sprint/pace')
            page.wait_for_url('**/sprint/plan')
        else:
            click('Try again')
    ready=expanded.value.json()
    assert ready['state']=='ready' and ready['done']==7,ready
    plan_input=query('return (await db.executionPlan.findFirst()).plan.input')
    assert plan_input['budget']=='ZERO' and plan_input['experienceLevel']=='NO_CODE_AI'
    assert query('return db.executionTask.count({where:{OR:[{toolPaid:{not:null}},{aiRecommended:"PAID"}]}})')==0
    print('PASS budget filtering and interrupted plan recovery',flush=True)
    assert plan_input['dailyMinutes']==45 and plan_input['targetDays']==7
    assert plan_input['dailyHours']==0.75 and plan_input['pace']=='SLOW'
    assert plan_input['firstMove']==score['commitment']['firstMove']
    assert req('/api/l2/plan')['state']=='ready'
    assert req('/api/l2/plan/expand',{})['state']=='ready'
    assert query("return db.analyticsEvent.count({where:{name:'plan_generated'}})")==1
    visit('/sprint/plan')
    audit_screen(page,'plan')
    click('Open today’s task')
    page.wait_for_url('**/sprint/day/1')
    visit('/dashboard')
    assert '0 of 7 completed' in page.locator('main').inner_text()
    click('Open today’s task')
    page.wait_for_url('**/sprint/day/1')
    visit('/sprint/day/2')
    assert page.locator('#proof-content').count()==0
    assert 'Scheduled to open' in page.locator('main').inner_text()
    print('PASS setup, duplicate prevention, outline and expansion via local model fixture, dashboard',flush=True)
    tasks = query('return db.executionTask.findMany({orderBy:{dayNumber:"asc"},select:{id:true,dayNumber:true}})')
    assert len(tasks)==7
    watch=WATCH.get(timeout=4)
    assert watch.startswith(BASE+'/watch/')
    visitor=browser.new_context(reduced_motion='reduce')
    visitor.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') else r.abort())
    guest=visitor.new_page()
    guest.set_default_timeout(8000)
    beacons=[]
    guest.on('request',lambda r:beacons.append(True) if r.url.endswith('/api/track/view') else None)
    guest.goto(watch)
    guest.get_by_role('button',name='Accept invitation').wait_for()
    assert query("return db.accountabilityPartner.count({where:{status:'INVITED'}})")==1
    assert idea not in guest.locator('main').inner_text()
    guest.get_by_role('button',name='Accept invitation').click()
    guest.get_by_text('Proved',exact=True).wait_for()
    assert idea not in guest.locator('main').inner_text() and TITLES[0] not in guest.locator('main').inner_text()
    assert not beacons
    visit('/accountability')
    assert 'Accepted' in page.locator('main').inner_text()
    capture_preview('partner-management')
    page.once('dialog',lambda d:d.accept())
    click('Revoke link')
    page.get_by_text('Access closed',exact=False).wait_for()
    guest.reload()
    guest.get_by_text('This link is closed',exact=True).wait_for()
    visitor.close()
    print('PASS opt-in partner progress, no private content or analytics beacon, link revocation',flush=True)
    quit_result=req('/api/l2/sprint/quit',dict(reason='Testing a different lesson format.',confirm=True))
    assert quit_result['quit'] and not quit_result['banLiftDate']
    undo=UNDO.get(timeout=3)
    preview=api.get(undo,max_redirects=0)
    assert preview.status==200 and 'Restore sprint' in preview.text() and state()['status']=='QUIT'
    assert 'restored=1' in api.post(undo,max_redirects=0).headers['location']
    record(undo.removeprefix(BASE))
    assert 'link-expired' in api.post(undo,max_redirects=0).headers['location']
    print('PASS quit, restore and replay protection',flush=True)
    assert state()['currentDay']==1 and query('return db.executionTask.count({where:{status:"UNLOCKED"}})')==1
    assert req('/api/l2/sprint/quit',dict(reason='Double-check the next format.',confirm=True))['quit']
    again=UNDO.get(timeout=3)
    assert again!=undo
    visit('/wall')
    assert 'No public entries yet' in page.locator('main').inner_text()
    visit('/dashboard')
    page.once('dialog',lambda d:d.accept())
    click('Restore sprint')
    page.wait_for_url('**/dashboard?restored=1')
    assert 'link-expired' in api.post(again,max_redirects=0).headers['location']
    req('/api/l2/sprint/pause',{})
    assert state()['status']=='PAUSED'
    visit('/dashboard')
    assert page.get_by_role('button',name='Resume sprint').is_visible()
    visit('/sprint/day/1')
    assert page.locator('#proof-content').count()==0
    req('/api/l2/sprint/resume',{})
    assert state()['status']=='ACTIVE'
    print('PASS pause and resume', flush=True)
    for i, task in enumerate(tasks,1):
        # Move only this test task's clock, never submit a status on behalf of the app.
        query(f"""const dueAt=new Date(Date.now()-120000);
        await db.executionTask.updateMany({{where:{{dayNumber:{i}}},data:{{dueAt}}}});
        if({i}===7) await db.sprint.updateMany({{data:{{endDate:dueAt}}}});""")
        tick()
        tick()
        assert state()['currentDay']==i and state()['status']=='ACTIVE', (i,state())
        if i==3:
            visit('/dashboard')
            capture_preview('dashboard')
            assert '2 of 7 completed' in page.locator('main').inner_text()
            click('Notifications')
            page.wait_for_url('**/notifications')
            page.get_by_text('Day 1 · Proof accepted',exact=False).wait_for()
            capture_preview('notifications')
            click('Mark all as read')
            page.get_by_text('All caught up',exact=True).wait_for()
            def change(label):
                control=page.get_by_role('switch',name=label)
                before=control.get_attribute('aria-checked')
                control.click()
                page.locator('[role=switch][aria-label="'+label+'"][aria-checked="'+('false' if before=='true' else 'true')+'"]').wait_for()
            change('Recovery & review')
            page.get_by_label('Task email time').select_option('960')
            page.get_by_text('Emails use the first selected time',exact=False).wait_for()
            click('24 hours')
            page.get_by_text('End snooze',exact=True).wait_for()
            visit('/notifications')
            assert page.get_by_role('switch',name='Recovery & review').get_attribute('aria-checked')=='false'
            assert page.get_by_label('Task email time').input_value()=='960'
            assert page.get_by_text('All caught up',exact=True).count()==1
            capture_preview('notifications-muted')
            click('End snooze')
            page.get_by_text('24 hours',exact=True).wait_for()
            change('Recovery & review')
            page.get_by_label('Task email time').select_option('')
            page.get_by_text('Emails use the first selected time',exact=False).wait_for(state='hidden')
            click('Open task')
            page.wait_for_url('**/sprint/day/3')
            print('PASS notification center, mark read, saved preferences, snooze and task link',flush=True)
            visit('/dashboard')
            click('Go to proof')
            page.wait_for_url('**/sprint/day/3#proof')
            page.locator('#proof-content').wait_for()
        visit('/sprint/day/'+str(i))
        path = '/api/l2/task/'+task['id']+'/proof'
        assert page.get_by_role('button',name='Written',exact=True).get_attribute('aria-pressed')=='true'
        if i==3:
            page.get_by_role('checkbox').first.check()
            assert '1 of 3 steps checked' in page.locator('main').inner_text()
            capture_preview('daily-task')
        if i==1:
            schedule=query('return db.sprint.findFirst({select:{timezone:true,checkinMinute:true}})')
            now=datetime.datetime.now(datetime.timezone.utc)
            offset=12-now.hour
            zone='Etc/GMT'+('%+d' % -offset) if offset else 'UTC'
            query(f"""await db.sprint.updateMany({{data:{{timezone:'{zone}',checkinMinute:{720+now.minute}}}}})""")
            prefs='/api/notifications'
            def sent():
                return req('/api/cron/checkins',cron=True)['sent']
            req(prefs,dict(action='settings',minute=1320),400)
            req(prefs,dict(action='settings',daily=False,userId='somebody-else'),400)
            req(prefs,dict(action='snooze',hours=24))
            assert sent()==0
            req(prefs,dict(action='snooze',hours=0))
            req(prefs,dict(action='settings',minute=900))
            assert sent()==0
            req(prefs,dict(action='settings',minute=None,daily=False))
            assert sent()==0
            req(prefs,dict(action='settings',daily=True))
            assert sent()==1 and sent()==0
            assert query("return db.emailEvent.count({where:{kind:'daily_task',scheduledFor:{not:null},providerId:'dev-console'}})")==1
            daily=STOP.get(timeout=3)
            assert daily.startswith(BASE+'/api/unsubscribe?token=')
            assert api.get(daily,max_redirects=0).status in [302,307]
            assert req('/api/account/export')['account']['notifications']['daily']
            assert req(daily.removeprefix(BASE),{})['scope']=='daily'
            settings=req('/api/account/export')['account']['notifications']
            assert not settings['daily'] and settings['recovery'] and state()['status']=='ACTIVE'
            req(prefs,dict(action='settings',daily=True))
            print('PASS preferences, snooze, delivery timing, duplicate suppression and signed email opt-out',flush=True)
            query('await db.sprint.updateMany({data:'+json.dumps(schedule)+'})')
            req('/api/l2/task/'+tasks[1]['id']+'/proof',dict(proofType='TEXT',content='later'),409)
            base=path.removesuffix('proof')
            req(base+'question',dict(question='Why should I interview a teacher?'))
            req(base+'stuck',dict(blockDescription='The teacher is not available for a call.'))
            page.locator('#proof-content').fill('too short')
            click('Link')
            page.locator('#proof-content').fill('invalid')
            assert page.get_by_role('button',name='Submit proof').is_disabled()
            click('Written')
            assert page.locator('#proof-content').input_value()=='too short'
            assert page.get_by_role('button',name='Submit proof').is_disabled()
            assert '18 more needed' in page.locator('main').inner_text()
            # Simulate an older client to test server rejection and the restored retry form.
            result = req(path,dict(proofType='TEXT',content='too short'))
            assert result['consequence']=='resubmit',result
            visit('/sprint/day/1')
            assert page.locator('#proof-content').input_value()=='too short'
            assert 'Review feedback' in page.locator('main').inner_text()
        if i in [2,7]:
            now=datetime.datetime.now(datetime.timezone.utc)
            offset=12-now.hour
            zone='Etc/GMT'+('%+d' % -offset) if offset else 'UTC'
            query(f"""await db.sprint.updateMany({{data:{{timezone:'{zone}',consecutiveMisses:{2 if i==2 else 0}}}}})""")
            assert sent()==1
            if i==2:
                req(prefs,dict(action='settings',recovery=False))
                assert sent()==0
                req(prefs,dict(action='settings',recovery=True))
            kind='recovery_task' if i==2 else 'final_checkin'
            assert query(f"return db.emailEvent.count({{where:{{kind:'{kind}',dayNumber:{i},providerId:'dev-console'}}}})")==1
            query('await db.sprint.updateMany({data:'+json.dumps({**schedule,'consecutiveMisses':0})+'})')
        proof = f'For day {i} the tutor tested our sample lesson with two students and reported that a short practice section would make the material much easier to follow.'
        click('Written')
        page.locator('main textarea').first.fill(proof)
        with page.expect_response(BASE+path) as submitted:
            click('Submit proof')
        result=submitted.value.json()
        assert result['consequence']=='complete' and result['checks'][0]['outcome']=='pass',result
        page.get_by_text(f'Day {i} complete',exact=True).wait_for()
        assert page.locator('#proof-content').count()==0
        if i==1:
            click('View submitted proof')
            assert proof in page.locator('main').inner_text()
            click('Back to my sprint')
            page.wait_for_url('**/dashboard')
            page.get_by_text('1 of 7 completed',exact=True).wait_for()
            assert 'Scheduled for' in page.locator('main').inner_text()
            print('PASS locked and paused days, draft switching, link validation, review recovery and receipt',flush=True)
        if i==7:
            assert 'final day' in page.locator('main').inner_text()
        tick()
        if i < 7:
            assert state()['currentDay'] in [i,i+1], ('between days',i,state())
    assert state()['status']=='COMPLETED',state()
    visit('/sprint/summary/'+sprint)
    audit_screen(page,'summary')
    assert req('/api/stats')['completed']==1
    print('PASS seven days, retry, proof checks, repeated sweeps, completion and summary',flush=True)
    ctx.clear_cookies()
    page.goto(BASE+'/sprint/summary/'+sprint)
    page.wait_for_url('**/register?intent=returning**')
    page.get_by_text('Welcome back',exact=True).wait_for()
    page.wait_for_timeout(350)
    page.locator('#email').fill('journey@example.invalid')
    page.locator('#consent').click()
    click('Send my link')
    page.goto(MAIL.get(timeout=5))
    page.get_by_role('button',name='Continue and sign in').click()
    page.wait_for_url('**/sprint/summary/'+sprint)
    print('PASS signed-out email link returns to summary',flush=True)
    ctx.clear_cookies()
    req('/api/l2/register',dict(email='journey@example.invalid',consentToCheckins=True,intent='get_users'))
    page.goto(MAIL.get(timeout=5))
    page.get_by_role('button',name='Continue and sign in').click()
    page.wait_for_url('**/get-users?start=1')
    page.locator('main').wait_for()
    for answer in ['Lesson library for piano teachers','Private music teachers',
                   'Writing new piano lessons takes too much time','Printed books']:
        page.locator('main textarea').fill(answer)
        click('Next')
    click('Free')
    click('Next')
    click('Launched, no users')
    click('Next')
    page.locator('main textarea').fill('Independent piano teachers')
    click('See my strategy')
    plan_link = page.locator('main a[href="/get-users/plan"]').first
    plan_link.wait_for()
    audit_screen(page,'campaign-strategy')
    page.evaluate('document.fonts.ready')
    plan_link.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    plan_link.click()
    page.wait_for_url('**/get-users/plan')
    page.get_by_role('radio',name=re.compile('30 min a day')).wait_for()
    assert page.get_by_role('radio',name=re.compile('30 min a day')).is_checked()
    if '--library' in sys.argv:
        click('Full plan')
    click('Create my plan')
    page.locator('#evidence').wait_for()
    audit_screen(page,'week')
    capture_preview('acquisition-week')
    page.locator('#evidence').fill('A local unsent draft')
    page.reload()
    page.get_by_text('Draft restored in this tab.',exact=False).wait_for()
    assert page.locator('#evidence').input_value()=='A local unsent draft'
    click('Clear draft')
    assert not page.locator('#evidence').input_value()
    print('PASS campaign draft recovery and removal',flush=True)
    req('/api/acquire/plan',dict(pace='invalid'),400)
    req('/api/acquire/plan',dict(campaignId='11111111-1111-4111-8111-111111111111'),409)
    campaign=req('/api/acquire/plan',{})
    assert len(campaign['days'])==7 and campaign['reused']
    if '--library' in sys.argv:
        assert campaign['days'][0]['checks'][0]['count']==20
    else:
        assert campaign['days'][0]['checks'][0]['count']==5
        assert all(d['estimatedHours']==0.5 for d in campaign['days'])
    intake=dict(product='Lesson library for piano teachers',audience='Private music teachers',
        problem='Writing new piano lessons takes too much time',alternative='Printed books',pricing='FREE',
        stage='NO_USERS',idealUsers='Independent piano teachers')
    conflict=req('/api/acquire',intake,409)
    assert conflict['fields']['campaignId']==campaign['campaignId']
    req('/api/acquire',dict(**intake,archiveExisting=True,replaceId='11111111-1111-4111-8111-111111111111'),409)
    req('/api/acquire/prospects',dict(name='Invalid',url='file:///invalid'),400)
    temp=req('/api/acquire/prospects',dict(name='Synthetic contact',url='https://example.invalid/profile'))['prospect']
    visit('/get-users/plan')
    click('Insert saved profile links (1)')
    assert page.locator('#evidence').input_value()=='https://example.invalid/profile'
    req('/api/acquire/prospects?id='+temp['id'],method='DELETE')
    days=campaign['days']
    def evidence(day):
        host=next((c['value'] for c in day['checks'] if c['type']=='urls_on_host'),'example.invalid')
        links='\n'.join('https://'+host+'/test-only/'+str(i) for i in range(20))
        if any(c['type']=='min_urls' for c in day['checks']):
            return links
        return 'Synthetic local record of the conversation. ' * 30
    proof='/api/acquire/proof'
    # A separate, authenticated local account must not see or edit the first campaign.
    # Simulate the separate observer on a distinct test address for the signup limit.
    other=browser.new_context(extra_http_headers={'x-forwarded-for':'192.0.2.2'})
    try:
        registration=other.request.post(BASE+'/api/l2/register',data=dict(
            email='campaign-observer@example.invalid',consentToCheckins=True,intent='get_users'))
        assert registration.status==200
        sign_in=MAIL.get(timeout=5)
        assert sign_in.startswith(BASE+'/')
        other.request.post(sign_in,max_redirects=0)
        other_data=other.request.get(BASE+'/api/account/export').json()
        assert other_data['campaigns']==[] and other_data['l1Scores']==[]
        isolated=other.request.post(BASE+'/api/notifications',data=dict(action='settings',daily=False)).json()
        assert isolated['recent']==[] and isolated['focus'] is None
        assert req('/api/account/export')['account']['notifications']['daily']
        assert other.request.post(BASE+proof,data=dict(taskId=days[0]['id'],content=evidence(days[0]))).status==404
        assert other.request.patch(BASE+'/api/acquire/funnel',data=dict(campaignId=campaign['campaignId'],
            found=1,contacted=0,replied=0,conversations=0,trials=0,active=0,paying=0)).status==404
        assert other.request.post(BASE+'/api/account/sign-out',data={},headers={'Origin':'https://foreign.invalid'}).status==403
        assert other.request.get(BASE+'/api/account/export').status==200
        second_device=browser.new_context(storage_state=other.storage_state())
        try:
            assert second_device.request.get(BASE+'/api/account/export').status==200
            assert other.request.post(BASE+'/api/account/sign-out',data={}).status==200
            assert second_device.request.get(BASE+'/api/account/export').status==401
        finally:
            second_device.close()
        record('/api/account/sign-out')
        assert other.request.get(BASE+'/api/account/export').status==401
    finally:
        other.close()
    req(proof,dict(taskId=days[1]['id'],content=evidence(days[1])),409)
    req(proof,dict(taskId=days[0]['id'],content='https://example.invalid/test '*25),422)
    page.locator('#evidence').fill(evidence(days[0]))
    click('Complete day 1')
    page.get_by_text('Complete day 2',exact=True).wait_for()
    req(proof,dict(taskId=days[0]['id'],content=evidence(days[0])),409)
    visit('/get-users/plan')
    assert page.get_by_text('Complete day 2',exact=True).count()
    print('PASS acquisition intake, week creation, evidence checks, ordered unlock and reload',flush=True)
    visit('/get-users/people')
    page.locator('input[name=name]').fill('Example Tutor')
    page.locator('textarea[name=note]').fill('Test invitation')
    click('Add person')
    page.get_by_text('Person added.',exact=True).wait_for()
    click('Edit note')
    page.get_by_label('Edit note',exact=True).fill('Planning a duet')
    click('Save note')
    page.get_by_text('Note saved.',exact=True).wait_for()
    page.get_by_role('button',name='Contacted',exact=True).click()
    page.get_by_text('Stage updated.',exact=True).wait_for()
    query("return db.prospect.updateMany({data:{contactedAt:new Date(Date.now()-4*86400000)}})")
    visit('/notifications')
    page.get_by_text('Review your follow-ups',exact=False).click()
    page.wait_for_url('**/get-users/people?view=waiting')
    visit('/get-users/dashboard')
    capture_preview('acquisition')
    click('Review follow-ups')
    page.get_by_text('Planning a duet',exact=True).wait_for()
    capture_preview('acquisition-people')
    page.get_by_label('Search people').fill('missing')
    page.get_by_text('No matches',exact=True).wait_for()
    page.get_by_label('Search people').fill('duet')
    message_link = page.get_by_role('link', name='Draft message', exact=True)
    message_link.scroll_into_view_if_needed()
    message_link.click()
    page.wait_for_url('**/get-users/messaging?person=*')
    draft=page.get_by_role('textbox',name='Your message')
    assert 'Hi Example' in draft.input_value() and 'Planning a duet' not in draft.input_value()
    draft.fill('Local draft only')
    click('First message')
    click('Follow-up')
    assert draft.input_value()=='Local draft only'
    click('Reset draft')
    assert 'Hi Example' in draft.input_value()
    capture_preview('acquisition-drafts')
    visit('/get-users/funnel')
    assert page.get_by_label('Found',exact=True).is_editable()==False
    click('Manual counts')
    page.get_by_label('Contacted',exact=True).fill('25')
    assert page.get_by_role('button',name='Save counts').is_disabled()
    counts=dict(campaignId=campaign['campaignId'],found=2,contacted=25,replied=0,conversations=0,trials=0,active=0,paying=0)
    req('/api/acquire/funnel',counts,422,method='PATCH')
    page.get_by_label('Found',exact=True).fill('30')
    page.get_by_label('Replied',exact=True).fill('2')
    click('Save counts')
    page.get_by_text('Counts saved.',exact=True).wait_for()
    visit('/get-users/funnel')
    assert page.get_by_label('Found',exact=True).input_value()=='30'
    capture_preview('acquisition-funnel')
    click('People list')
    assert page.get_by_label('Found',exact=True).input_value()=='1'
    visit('/get-users/dashboard')
    page.locator('#x-hyp').fill('Two free lessons will improve conversions')
    page.locator('#x-metric').fill('sign ups')
    page.locator('#x-target').fill('3')
    click('Start experiment')
    page.get_by_text('Running',exact=True).wait_for()
    if '--library' not in sys.argv:
        visit('/get-users/plan')
        page.locator('#evidence').fill('I prepared five questions about the last lesson each person taught.')
        confirm=page.locator('main input[type=checkbox]')
        confirm.check()
        assert page.get_by_role('button',name='Complete day 2').is_enabled()
        page.locator('#evidence').fill('I changed the last question after reading the thread.')
        assert not confirm.is_checked()
        assert not page.get_by_role('button',name='Complete day 2').is_enabled()
        click('Clear draft')
        assert not page.locator('#evidence').input_value()
        page.reload()
        page.locator('#evidence').wait_for()
        assert not page.locator('#evidence').input_value()
        print('PASS editing proof revokes confirmation and clearing persists on reload',flush=True)
    for day in days[1:]:
        data=dict(taskId=day['id'],content=evidence(day))
        if day['proofKind']=='HUMAN':
            req(proof,data,422)
        req(proof,dict(**data,confirmed=True))
    visit('/get-users/plan')
    assert 'Week complete' in page.locator('main').inner_text()
    visit('/get-users/dashboard')
    assert 'Review results' in page.locator('main').inner_text()
    print('PASS people, follow-up, private drafts, saved counts, first experiment and seven days',flush=True)
    req('/api/admin/session',{'token':ADMIN})
    for section in ('metrics','users','anti-charity','flagged'):
        req('/api/admin/'+section)
    req('/api/admin/session',method='DELETE')
    req('/api/admin/metrics',status=401)
    export=req('/api/account/export')
    assert len(export['campaigns'][0]['prospects'])==1 and len(export['campaigns'][0]['experiments'])==1
    unsubscribe=node('--import','tsx','-e',
        "console.log(require('./src/lib/email/templates.ts').unsubscribeUrl(process.argv[1],'marketing'))",export['account']['id'])
    assert unsubscribe.startswith(BASE+'/api/unsubscribe?token=')
    assert req(unsubscribe.removeprefix(BASE),{})['scope']=='marketing'
    assert len(export['l1Scores'])==1 and 'sessionId' not in export['l1Scores'][0]
    req('/api/account/delete',{},400)
    req('/api/account/delete',dict(userId=other_data['account']['id'],confirm='DELETE'),400)
    visit('/account')
    audit_screen(page,'account')
    page.get_by_text('Delete account',exact=True).click()
    remove=page.get_by_role('button',name='Permanently delete account')
    assert remove.is_disabled()
    page.get_by_label('Type DELETE to confirm').fill('DELETE')
    with page.expect_response('**/api/account/delete') as erased:
        remove.click()
    assert erased.value.status==200
    page.wait_for_url(BASE+'/')
    assert query("return db.l1Score.count({where:{userId:{not:null}}})")==0
    assert query('return db.smokeTestResponse.count()')==0
    assert query("return db.executionTask.count({where:{taskTitle:{not:'[removed]'}}})")==0
    req('/api/account/export',status=401)
    assert query('return db.campaign.count()')==0
    assert query('return db.prospect.count()')==0
    assert query('return db.experiment.count()')==0
    assert query('return (await db.executionPlan.findFirst()).plan')=={}
    assert not issues,issues
    print('PASS admin session, metrics, export, test account deletion and session invalidation',flush=True)

    # Second account to exercise the alternative task and moderation flows.
    second='second@example.invalid'
    req('/api/l2/register',dict(email=second,consentToCheckins=True))
    page.goto(MAIL.get(timeout=4))
    page.get_by_role('button',name='Continue and sign in').click()
    page.wait_for_url('**/setup**')
    uid=req('/api/account/export')['account']['id']
    public=req('/api/l2/sprint/setup',{**launch,'intensityLevel':'PUBLIC','displayName':'QA Tutor'})
    visit('/sprint/pace')
    assert page.locator('#hours').is_visible()
    req('/api/l2/plan',dict(pace='SLOW'),202)
    assert req('/api/l2/plan/expand',{})['state']=='ready'
    def open_day():
        current=req('/api/account/export')['sprints'][0]['tasks']
        return '/api/l2/task/'+next(t['id'] for t in current if t['status'] in ['UNLOCKED','IN_PROGRESS'])+'/'
    req(open_day()+'request-resubmissions',dict(reason='The draft needs another pass.'))
    req(open_day()+'defer',{})
    req(open_day()+'dispute',dict(argument='I will make a worksheet before the live lesson to get early feedback.'))
    assert req(open_day()+'skip',dict(reason='The practice room will be closed for renovation all day.'))['decision']=='APPROVED'
    visit('/dashboard')
    assert '0 of 7 completed' in page.locator('main').inner_text()
    assert '1 skipped' in page.locator('main').inner_text()
    visit('/sprint/plan')
    assert page.locator('main').get_by_text('Skipped', exact=True).is_visible()
    print('PASS skipped work is distinct from completed proof on dashboard and full plan',flush=True)
    req('/api/l2/sprint/stall',dict(reason='TOO_DIFFICULT'))
    held=req('/api/l2/sprint/quit',dict(reason='QA guard unavailable when publishing',confirm=True))
    assert held['wallStatus']=='PENDING' and held['completed']==0
    held_link=UNDO.get(timeout=4)
    visit('/wall')
    assert 'No public entries yet' in page.locator('main').inner_text()
    visit('/accountability')
    assert 'Awaiting review' in page.locator('main').inner_text()
    assert query("return db.moderationFlag.count({where:{subjectType:'wall',state:'PENDING'}})")==1
    page.once('dialog',lambda d:d.accept())
    click('Restore sprint')
    page.wait_for_url('**/dashboard?restored=1')
    assert 'link-expired' in api.post(held_link,max_redirects=0).headers['location']
    assert query("return db.moderationFlag.count({where:{subjectType:'wall',state:'PENDING'}})")==0
    assert query("return db.user.count({where:{banStatus:'BANNED'}})")==0
    print('PASS held entry privacy, cleanup on restore and cooldown removal',flush=True)
    visit('/dashboard')
    page.get_by_role('button',name=re.compile('I want to quit')).click()
    page.locator('#quit-reason').fill('The class is no longer running.')
    click('Outside blocker')
    assert 'wall preview' in page.locator('main').inner_text().lower()
    assert page.get_by_role('button',name='End my sprint').is_disabled()
    page.get_by_role('checkbox',name=re.compile('Allow visitors')).check()
    page.get_by_role('checkbox',name=re.compile('I understand my entry')).check()
    capture_preview('accountability-preview')
    with page.expect_response('**/api/l2/sprint/quit') as ending:
        click('End my sprint')
    assert ending.value.status==200
    page.get_by_role('button',name='Restore sprint').wait_for()
    assert query("return db.wallOfQuitters.count({where:{isVisible:true,moderation:'APPROVED',helpWanted:true,sprint:{status:'QUIT'}}})")==1
    assert req('/api/l2/sprint/setup',launch,409)['error']=='cooldown'
    visit('/dashboard')
    assert 'days remaining' in page.locator('main').inner_text()
    capture_preview('accountability-recovery')
    visit('/accountability')
    assert page.get_by_text('Missed',exact=True).locator('..').locator('dd').inner_text()=='0'
    assert page.get_by_text('Skipped',exact=True).locator('..').locator('dd').inner_text()=='1'
    assert page.get_by_text('Proved',exact=True).locator('..').locator('dd').inner_text()=='0'
    with page.expect_response('**/api/accountability',timeout=15000) as change:
        page.get_by_role('button',name='Stop offers',exact=True).click()
    assert change.value.ok, change.value.status
    page.get_by_role('button',name='Allow offers').wait_for()
    wall=query('return db.wallOfQuitters.findFirst({where:{isVisible:true}})')
    offer=dict(entryId=wall['id'],message='I can share sample exercises for the piano class.')
    req('/api/wall/offer',offer,404)
    page.once('dialog',lambda d:d.accept())
    with page.expect_response('**/api/accountability',timeout=15000) as change:
        page.get_by_role('button',name='Allow offers',exact=True).click()
    assert change.value.ok, change.value.status
    page.get_by_role('button',name='Stop offers').wait_for()
    page.get_by_text('Open to offers',exact=True).wait_for()
    visit('/accountability')
    page.get_by_role('button',name='Stop offers').wait_for()
    req('/api/wall/offer',offer,409)
    query("await db.user.updateMany({where:{banStatus:'BANNED'},data:{banLiftDate:new Date(0)}})")
    visit('/dashboard')
    assert 'days remaining' not in page.locator('main').inner_text()
    wall=query('return db.wallOfQuitters.findFirst({where:{isVisible:true}})')
    owner_cookies=ctx.cookies()
    ctx.clear_cookies()
    req('/api/accountability',dict(action='hide',id=wall['id'],sprintId=public['sprintId']),401)
    visit('/wall')
    assert 'QA Tutor' in page.locator('main').inner_text() and 'example.invalid' not in page.locator('main').inner_text()
    capture_preview('wall-public')
    page.locator('select[name=blocker]').select_option('NOT_ENOUGH_TIME')
    click('Apply filters')
    page.get_by_text('No entries match',exact=False).wait_for()
    visit('/wall?view=help&blocker=EXTERNAL_BLOCKER')
    click('Report')
    page.locator('select[name=reason]').select_option('other')
    click('Submit report')
    page.get_by_text('Reported for review.',exact=True).wait_for()
    assert query('return db.report.count()')>=1
    req('/api/wall/offer',dict(entryId=wall['id'],message='QA guard unavailable for this test message'),422)
    click('Offer a suggestion')
    page.get_by_label('Your suggestion').fill(offer['message'])
    click('Submit suggestion')
    page.get_by_text('Offer submitted.',exact=False).wait_for()
    ctx.add_cookies(owner_cookies)
    visit('/accountability')
    page.once('dialog',lambda d:d.accept())
    with page.expect_response('**/api/accountability',timeout=15000) as removal:
        page.get_by_role('button',name='Remove from Wall',exact=True).click()
    assert removal.value.ok, removal.value.status
    page.get_by_text('Off the Wall',exact=True).wait_for(timeout=15000)
    assert query("return db.wallOfQuitters.count({where:{anonymized:true,helpWanted:false,isVisible:false}})")==1
    ctx.clear_cookies()
    visit('/wall')
    assert 'QA Tutor' not in page.locator('main').inner_text()
    assert 'restored=1' in api.post(UNDO.get(timeout=4),max_redirects=0).headers['location']
    req('/api/wall/offer',offer,404)
    visit('/wall')
    assert 'QA Tutor' not in page.locator('main').inner_text()
    ctx.add_cookies(owner_cookies)
    def review_count():
        return query("return db.emailEvent.count({where:{kind:'sprint_review',sentAt:{not:null}}})")
    now=datetime.datetime.now(datetime.timezone.utc)
    def tz(hour):
        offset=hour-now.hour
        return 'Etc/GMT'+('%+d' % -offset) if offset else 'UTC'
    night=tz(0 if now.hour<=12 else 23)
    query(f"""const sprintId='{public['sprintId']}';
    await db.executionTask.updateMany({{where:{{sprintId,dayNumber:{{lte:2}}}},data:{{status:'MISSED',missedAt:new Date()}}}});
    await db.sprint.update({{where:{{id:sprintId}},data:{{timezone:'{night}',reviewOpenedAt:new Date()}}}})""")
    tick()
    assert review_count()==0
    query(f"""await db.sprint.update({{where:{{id:'{public['sprintId']}'}},data:{{timezone:'{tz(12)}'}}}})""")
    req(prefs,dict(action='settings',recovery=False))
    tick()
    assert review_count()==0
    req(prefs,dict(action='settings',recovery=True))
    tick()
    tick()
    assert review_count()==1 and sent()==0
    visit('/notifications')
    click('Adjust my plan')
    page.wait_for_url('**/dashboard#review')
    print('PASS deferred review, recovery opt-out, review deduplication and dashboard link',flush=True)
    req('/api/admin/session',dict(token=ADMIN))
    person=req('/api/admin/users',dict(query=uid))['people'][0]
    target=person['current']
    req('/api/admin/users/'+uid+'/sprint',{},400,method='DELETE')
    assert req('/api/admin/users/'+uid+'/sprint',dict(sprintId=target['id'],updatedAt=target['updatedAt'],confirm='DELETE'),method='DELETE')['deleted']
    assert req('/api/admin/users/'+uid,dict(userId=uid,version=person['version'],confirm='DELETE'),method='DELETE')['deleted']
    print('PASS task alternatives, public wall, offer, report and admin removal of QA records',flush=True)
    assert not issues,issues
    assert routes==exercised, sorted(routes-exercised)
    print(f'PASS exercised {len(exercised)} route paths, including rejection-only checks',flush=True)
    ctx.close()

if __name__ == '__main__':
    with socket.socket() as s:
        s.bind((HOST,0))
        port=s.getsockname()[1]
    staging='--private-staging' in sys.argv
    BASE=('https' if staging else 'http')+f'://{HOST}:{port}'
    fixture=ThreadingHTTPServer((HOST,0),Fixture)
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    env={k:v for k,v in os.environ.items() if k.upper() in {
        'PATH','SYSTEMROOT','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','COMSPEC','PATHEXT','WINDIR','PROGRAMDATA'}}
    for file in Path('.').glob('.env*'):
        for key in re.findall(r'^\s*(\w+)\s*=',file.read_text(encoding='utf-8-sig'),re.M):
            env[key]=''
    env.update(DATABASE_URL=DB,DIRECT_URL=DB,NEON_DATABASE_URL=DB,NEON_DIRECT_URL=DB,APP_URL=BASE,
               APP_SECRET=secrets.token_hex(40),OPENAI_API_KEY='fixture-only',RESEND_API_KEY='',
               GUARD_API_KEY='fixture-only',GUARD_BASE_URL=f'http://{HOST}:{fixture.server_port}/v1',
               OPENAI_BASE_URL=f'http://{HOST}:{fixture.server_port}/v1',GUARD_ENABLED='true',
               IDEA_LOCAL_CAPTURE_MAIL='1', ADMIN_TOKEN=ADMIN,CRON_SECRET=CRON,PLAN_BATCH_DELAY_MS='0',NEXT_TELEMETRY_DISABLED='1',
               CHECKPOINT_DISABLE='1',GIT_ALLOW_PROTOCOL='none',GIT_TERMINAL_PROMPT='0')
    if staging:
        env.update(IDEA_STAGE='rehearsal',ADMIN_TOKEN='',STAGING_ACCESS_KEY=secrets.token_hex(32),
                   STAGING_TESTERS='tester@example.invalid',SAFETY_ALERT_EMAILS='alerts@example.invalid',
                   OPENAI_API_KEY=secrets.token_hex(32),GUARD_API_KEY=secrets.token_hex(32),
                   OPENAI_MODERATION_KEY='',NEXT_PUBLIC_SENTRY_DSN='',NODE_ENV='production')
    # Isolate the integration suite from any installed services or project .env credentials.
    if '--build-private' in sys.argv:
        assert staging
    else:
        assert (ROOT/'.next/BUILD_ID').exists()
    proc = None
    candidate = None
    app_root = ROOT
    try:
        if staging:
            assert DB==env['DATABASE_URL']==env['DIRECT_URL']
            assert DB.endswith('@127.0.0.1:54329/postgres?schema='+SCHEMA)
            sql=node('scripts/staging-schema.mjs',SCHEMA)
            assert sql.startswith('BEGIN;\nCREATE SCHEMA "'+SCHEMA+'";')
            statements=[s.strip() for s in sql.split(';') if s.strip()]
            assert statements[0]=='BEGIN' and statements[-1]=='COMMIT'
            # Prisma's db execute command creates the namespace before reading
            # SQL. Use a single transaction so the create-only guard stays intact.
            query("""return db.$transaction(async tx=>{
                for (const sql of %s) await tx.$executeRawUnsafe(sql);
            },{timeout:30000})""" % json.dumps(statements[1:-1]))
            assert query("""return (await db.$queryRawUnsafe(
              "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema=current_schema()"))[0].n""")==sql.count('CREATE TABLE "')
            print('PASS fresh schema initialization',sql.count('CREATE TABLE "'),'tables',flush=True)
        else:
            node('node_modules/prisma/build/index.js','db','push','--skip-generate')
        node('node_modules/tsx/dist/cli.mjs','prisma/seed.ts')
        assert query("return db.user.count()")==0
        if staging:
            migration_drill()
        if '--build-private' in sys.argv:
            candidate=tempfile.TemporaryDirectory(prefix='.stage-',dir=ROOT)
            app_root=Path(candidate.name)/'app'
            print(node('scripts/staging-candidate.mjs','--out',str(app_root)),flush=True)
            assert not list(app_root.glob('.env*'))
            node(str(ROOT/'node_modules/next/dist/bin/next'),'build',cwd=app_root)
            print(node('scripts/check-public-assets.mjs','--env',cwd=app_root),flush=True)
        server=['node',str(ROOT/'scripts/rehearsal-https.mjs')] if staging else ['node','node_modules/next/dist/bin/next','start','-H',HOST,'-p',str(port)]
        proc=subprocess.Popen(server,
                              env=env,cwd=app_root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding='utf8',errors='replace')
        threading.Thread(target=capture,args=(proc,),daemon=True).start()
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError('Test web server failed to start')
            try:
                with socket.create_connection((HOST,port), timeout=0.2):
                    break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError('Test web server did not become ready')
        with sync_playwright() as p:
            browser=p.chromium.launch(headless='--admin-preview' not in sys.argv)
            try:
                if staging:
                    rehearsal_test(browser)
                elif '--admin-preview' in sys.argv or os.environ.get('IDEA_QA_ADMIN_ONLY')=='1':
                    admin_test(browser)
                else:
                    test(browser)
                assert not audit_failures, 'Review the local accessibility report above.'
            except Exception:
                for ctx in browser.contexts:
                    for pg in ctx.pages:
                        if pg.url.startswith(BASE) and pg.locator('main').count():
                            print('Last screen:',pg.locator('main').inner_text()[:350],flush=True)
                raise
            finally:
                browser.close()
    finally:
        if proc and proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
        fixture.shutdown()
        fixture.server_close()
        try:
            query('const schema=new URL(process.env.DATABASE_URL).searchParams.get("schema"); await db.$executeRawUnsafe("DROP SCHEMA IF EXISTS "+schema+" CASCADE")')
        finally:
            if candidate:
                path=Path(candidate.name).resolve()
                assert path.parent==ROOT and path.name.startswith('.stage-')
                candidate.cleanup()
