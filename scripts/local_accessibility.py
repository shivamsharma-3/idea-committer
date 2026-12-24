"""Run with the guarded loopback build. Use the bundled axe-core copy, without network access."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:3000'
AXE = (ROOT/'node_modules/axe-core/axe.min.js').read_text(encoding='utf8')

def audit(page, label):
    assert page.url.startswith('http://127.0.0.1:')
    page.evaluate('document.fonts.ready')
    if not page.evaluate("typeof window.axe !== 'undefined'"):
        page.add_script_tag(content=AXE)
    result = page.evaluate("""async () => {
        const violations = (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}})).violations;
        const failures = violations.map(v=>[v.id,v.nodes.length,...v.nodes.slice(0,2).map(n=>n.target.join(' ')+' '+(n.any[0]?.message??''))]);
        const off = Array.from(document.querySelectorAll('main :is(input,textarea,button,a,h1,h2,h3,select,p,summary,[role=button])')).filter(e=>{
            const r=e.getBoundingClientRect();
            return r.width && !e.closest('[aria-hidden=true],.sr-only') && (r.x < -1 || r.right > innerWidth+1 || (e.scrollWidth>e.clientWidth+2 && e.clientWidth && e.tagName==='BUTTON'));
        });
        if(off.length) failures.push(['overflow',off.length,...off.slice(0,3).map(e=>e.tagName+' '+e.className.slice(0,60))]);
        return failures;
    }""")
    width = page.viewport_size['width']
    print(label, width, result or 'PASS',flush=True)
    return result

def keyboard(browser):
    ctx=browser.new_context(reduced_motion='reduce',viewport={'width':320,'height':568})
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') and r.request.method=='GET' else r.abort())
    page=ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(BASE+'/')
    page.get_by_role('button',name='Switch to dark theme').wait_for()
    key=page.keyboard.press
    key('Tab')
    assert page.evaluate("document.activeElement.getAttribute('href')==='#content'")
    key('Enter')
    page.wait_for_function("document.activeElement.id==='content'")
    menu=page.get_by_role('button',name='Open menu')
    menu.focus()
    key('Enter')
    key('Tab')
    assert page.evaluate("document.activeElement.closest('nav')?.ariaLabel==='Primary'")
    key('Escape')
    page.wait_for_function("document.activeElement.ariaLabel==='Open menu'")
    key('Space')
    page.get_by_role('navigation',name='Primary').wait_for()
    page.set_viewport_size({'width':568,'height':260})
    page.wait_for_function("document.getElementById('site-menu').clientHeight <= innerHeight - 56")
    page.evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
    for _ in range(5):
        key('Tab')
    assert page.evaluate("document.activeElement.getBoundingClientRect().bottom<=innerHeight+1")
    key('Tab')
    page.get_by_role('navigation',name='Primary').wait_for(state='hidden')
    page.set_viewport_size({'width':320,'height':480})
    page.goto(BASE+'/ideas')
    page.get_by_role('button',name='Switch to dark theme').wait_for()
    print(page.get_by_role('tablist').aria_snapshot(),flush=True)
    filters=page.get_by_role('button',name='Filters',exact=True)
    filters.click()
    assert not audit(page,'library-filters')
    with page.expect_response('**/api/ideas?*') as response:
        page.get_by_label('Difficulty',exact=True).select_option('BEGINNER')
    assert response.value.status==200
    page.get_by_role('button',name='Filters (1)').click()
    assert page.locator('#idea-filters').is_hidden()
    page.get_by_role('button',name='Clear filters').click()
    assert page.get_by_label('Difficulty',exact=True).input_value()==''
    page.locator('#tab-library').focus()
    for k,tab in [('End','own'),('Home','library'),('ArrowRight','finder')]:
        key(k)
        page.wait_for_function("id=>document.activeElement.id===id && document.activeElement.ariaSelected==='true'",arg='tab-'+tab)
    launcher=page.get_by_role('button',name='Find ideas for me')
    launcher.focus()
    key('Enter')
    page.wait_for_function("document.activeElement.id==='question-title'")
    modal=page.get_by_role('dialog')
    assert modal.evaluate("d=>d.matches(':modal') && d.clientHeight<=innerHeight && d.scrollWidth<=d.clientWidth")
    assert not audit(page,'idea-dialog')
    key('Tab')
    assert page.evaluate("document.activeElement.closest('dialog')!==null")
    key('Space')
    modal.get_by_role('button',name='Next').click()
    page.wait_for_function("document.activeElement.id==='question-title' && document.activeElement.textContent.includes('hours')")
    key('Escape')
    modal.wait_for(state='hidden')
    assert launcher.evaluate('el=>el===document.activeElement')
    # A local fixture only. The generation endpoint never receives this request.
    fixture={'name':'Piano notebook','category':'CONTENT','difficulty':'BEGINNER',
             'description':'Write a short lesson for new students.',
             'timeToFirstDollar':'UNDER_1_WEEK','upfrontCost':'FREE','requiredSkills':['Writing']}
    attempts=[]
    def generate(route):
        attempts.append(route.request.post_data_json['enjoys'])
        if len(attempts)==1:
            route.fulfill(status=503,json={'message':'Try once more.'})
        else:
            route.fulfill(json={'ideas':[fixture]})
    page.route(BASE+'/api/ideas/ai-generate',generate)
    key('Enter')
    for choice in ['1-2 hours','$0']:
        modal.get_by_role('button',name=choice,exact=True).click()
        modal.get_by_role('button',name='Next').click()
    modal.get_by_role('textbox').fill('Teaching piano')
    modal.get_by_role('button',name='Next').click()
    send=modal.get_by_role('button',name='Find my ideas')
    send.click()
    modal.get_by_role('alert').wait_for()
    assert modal.get_by_role('alert').inner_text()=='Try once more.'
    send.click()
    modal.wait_for(state='hidden')
    page.get_by_role('heading',name='Piano notebook').wait_for()
    assert attempts==['Teaching piano']*2
    assert page.evaluate("document.activeElement.textContent.includes('ideas for you') && document.activeElement.tagName==='H3'")
    assert not audit(page,'idea-results')
    print('PASS questionnaire retry preserved answers and focused the results',flush=True)
    submissions=[]
    def score(route):
        submissions.append(route.request.post_data_json)
        if len(submissions)==1:
            route.abort()
        else:
            route.fulfill(json={'scoreId':'sample','scores':{k:7 for k in ['clarity','fit','market','speed','risk']},
                'total':35,'interpretation':'Sample result','warnings':[],'source':'heuristic','degraded':True})
    page.route(BASE+'/api/l1/score',score)
    page.get_by_role('tab',name='My idea').click()
    page.locator('#own-idea').fill('Prepare a week of piano lessons')
    page.locator('#tab-library').click()
    page.get_by_label('Search ideas',exact=True).fill('piano')
    page.locator('#tab-own').click()
    assert page.locator('#own-idea').input_value()=='Prepare a week of piano lessons'
    page.locator('#tab-library').click()
    assert page.get_by_label('Search ideas',exact=True).input_value()=='piano'
    page.locator('#tab-own').click()
    page.get_by_role('button',name='Continue with my idea').click()
    page.wait_for_url(BASE+'/begin?draft=1')
    page.wait_for_function("document.querySelector('main textarea')?.value === 'Prepare a week of piano lessons'")
    assert not audit(page,'custom-idea')
    # Exercise the standalone score route separately using only a synthetic fixture.
    page.goto(BASE+'/score?idea=Prepare+a+week+of+piano+lessons')
    page.get_by_role('button',name='Switch to dark theme').wait_for()
    for name in ['Beginner','7 days','3–4 hours','Score my idea','Try again']:
        page.get_by_role('button',name=name).click()
    page.get_by_text('Sample result',exact=True).wait_for()
    assert len(submissions)==2 and submissions[0]==submissions[1]
    assert submissions[1]['dailyMinutes']==240 and submissions[1]['targetDays']==7 and submissions[1]['experienceLevel']=='BEGINNER'
    page.wait_for_function("document.activeElement.tagName==='H1'")
    assert not audit(page,'score-result')
    print('PASS offline scoring retry and result focus',flush=True)
    endpoint=BASE+'/api/track/view'
    page.route(endpoint,lambda route:route.fulfill(json={'counted':True}))
    def visit(path):
        with page.expect_request(endpoint) as beacon:
            page.goto(BASE+path)
        assert 'referer' not in beacon.value.all_headers()
        body=beacon.value.post_data_json
        assert body['path']==path.split('?')[0]
        return body.get('visitorId')
    assert not visit('/privacy?example=private')
    switch=page.get_by_role('switch',name='Detailed visitor measurement')
    switch.click()
    page.get_by_text('Enabled for future page views.').wait_for()
    visitor=visit('/ideas')
    assert visitor and visit('/privacy')==visitor
    page.locator('[role=switch][aria-checked=true]').wait_for()
    switch.click()
    page.get_by_text('Detailed measurement is off.').wait_for()
    assert not visit('/ideas')
    print('PASS private idea handoff, aggregate default, measurement opt-in and withdrawal',flush=True)
    ctx.close()
    print('PASS skip link, navigation, short viewport, keyboard tabs, modal focus and Escape',flush=True)

def card_motion(browser):
    for mode in ('no-preference','reduce'):
        ctx=browser.new_context(viewport={'width':1320,'height':920},reduced_motion=mode)
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') and '/api/track/' not in r.request.url else r.abort())
        page=ctx.new_page()
        page.goto(BASE+'/ideas')
        page.get_by_role('button',name='Switch to dark theme').wait_for()
        card=page.locator('main article').first
        card.evaluate("n=>n.scrollIntoView({block:'center'})")
        box=card.bounding_box()
        page.mouse.move(box['x']+70,box['y']+94,steps=6)
        page.evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
        assert card.evaluate("n=>n.closest('.tilt-root').dataset.active==='true'")== (mode=='no-preference')
        if mode=='reduce':
            assert card.evaluate("n=>getComputedStyle(n.parentNode).transform")=='none'
        page.mouse.move(2,2)
        assert not card.evaluate("n=>n.closest('.tilt-root').dataset.active==='true'")
        card.locator('summary').press('Enter')
        card.get_by_text('Prototype plan',exact=True).wait_for()
        ctx.close()
    print('PASS pointer tilt, pointer exit, reduced motion and keyboard guide',flush=True)

def hero_motion(browser):
    ctx=browser.new_context(viewport={'width':1526,'height':808},color_scheme='dark')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') and r.request.method=='GET' else r.abort())
    page=ctx.new_page()
    issues=[]
    page.on('pageerror',lambda e:issues.append(e.name))
    page.goto(BASE+'/')
    page.get_by_role('button',name='Switch to light theme').wait_for()
    canvas=page.locator('[data-hero-object] canvas')
    canvas.wait_for()
    def image():
        return canvas.evaluate('n=>n.toDataURL()')
    def motion(expected):
        page.wait_for_timeout(180)
        before=image()
        assert len(before)>8000
        page.wait_for_timeout(220)
        assert (before != image()) == expected
    motion(True)
    assert page.locator('[data-hero-object] button').count()==0
    hand=page.locator('[data-dial-hand]')
    assert hand.get_attribute('transform')=='rotate(38)'
    page.evaluate('window.scrollTo(0,document.body.scrollHeight)')
    page.wait_for_function("""document.querySelector('[data-dial-hand]').getBoundingClientRect().y>innerHeight/2""")
    motion(False)
    page.evaluate('window.scrollTo(0,0)')
    motion(True)
    page.emulate_media(reduced_motion='reduce')
    motion(False)
    page.emulate_media(reduced_motion='no-preference')
    motion(True)
    for path in ['/','/ideas','/begin','/wall','/get-users']:
        page.goto(BASE+path)
        for width in (320,768,1280,1526):
            page.set_viewport_size({'width':width,'height':808})
            dial=page.locator('.page-dial')
            dial.wait_for()
            dial.locator('.dial-compact path' if width<1261 else '.dial-wide path').first.wait_for()
            box=dial.bounding_box()
            assert box['x']>=width-120 and box['x']+box['width']<=width
            assert dial.evaluate("n=>getComputedStyle(n).pointerEvents=='none'")
            assert page.evaluate('document.body.scrollWidth <= innerWidth')
    assert not issues,issues
    ctx.close()
    print('PASS hero motion without controls, reduced motion, resume, offscreen stop and sitewide progress',flush=True)

def sample_sprint(browser):
    for width, motion in [(1440, 'no-preference'), (320, 'reduce')]:
        page = browser.new_page(viewport={'width': width, 'height': 800}, reduced_motion=motion)
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE+'/') and r.request.method=='GET' else r.abort())
        page.goto(BASE+'/')
        page.get_by_role('button', name='Switch to dark theme').wait_for()
        page.evaluate('document.fonts.ready')
        deck = page.get_by_role('region', name='Sample sprint')
        deck.evaluate("e=>e.scrollIntoView({block:'center', behavior:'instant'})")
        next_day = deck.get_by_role('button', name='Next sample day')
        previous = deck.get_by_role('button', name='Previous sample day')
        position = next_day.bounding_box()

        def check(day):
            assert deck.get_by_role('article').count() == 1
            assert deck.get_by_role('button', pressed=True).get_attribute('aria-label') == f'Day {day}'
            assert deck.get_by_role('article').get_attribute('data-day') == str(day-1)
            assert next_day.bounding_box() == position

        check(1)
        next_day.press('Enter')
        check(2)
        animated = deck.evaluate("e=>e.getAnimations({subtree:true}).some(a=>a instanceof CSSAnimation && a.effect.target.tagName==='ARTICLE')")
        assert animated == (motion == 'no-preference')
        assert next_day.evaluate('e=>e===document.activeElement')
        deck.get_by_role('button', name='Day 7').click()
        check(7)
        next_day.click()
        check(1)
        previous.click()
        check(7)
        deck.evaluate('e=>Promise.all(e.getAnimations({subtree:true}).map(a=>a.finished))')
        assert deck.locator('article:visible').count() == 1
        page.close()
    print('PASS sample cards, focus, fixed controls, wrap and reduced motion', flush=True)

def swipe_cards(browser):
    for width, mode in [(390, 'no-preference'), (320, 'reduce')]:
        page = browser.new_page(viewport={'width': width, 'height': 800}, has_touch=True,
                                is_mobile=True, reduced_motion=mode)
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE+'/') and r.request.method == 'GET' else r.abort())
        page.goto(BASE+'/')
        page.get_by_role('button', name='Switch to dark theme').wait_for()
        page.evaluate('document.fonts.ready')
        deck = page.get_by_role('region', name='Sample sprint')
        deck.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        cdp = page.context.new_cdp_session(page)
        box = deck.get_by_role('article').bounding_box()
        x, y = width / 2, box['y'] + box['height'] / 2

        def touch(kind, dx=0, dy=0):
            points = [] if kind in ('End', 'Cancel') else [{'x': x+dx, 'y': y+dy}]
            cdp.send('Input.dispatchTouchEvent', {'type':'touch'+kind, 'touchPoints':points})

        def check(day):
            assert deck.get_by_role('button', pressed=True).get_attribute('aria-label') == f'Day {day}'
            assert deck.get_by_role('article').get_attribute('data-day') == str(day-1)
            assert page.evaluate('document.body.scrollWidth <= innerWidth')

        def settle():
            deck.evaluate('e=>Promise.all(e.getAnimations({subtree:true}).map(a=>a.finished))')
            assert deck.locator('article:visible').count() == 1

        touch('Start')
        touch('Move', -20)
        touch('End')
        check(1)
        settle()
        touch('Start')
        touch('Move', -100)
        deck.locator('[data-state="drag"]').wait_for()
        check(1)
        shift = deck.get_by_role('article').bounding_box()['x'] - box['x']
        assert shift < -50 if mode == 'no-preference' else shift == 0
        touch('Cancel')
        check(1)
        settle()
        for distance, day in [(-110, 2), (110, 1), (110, 7), (-110, 1)]:
            touch('Start')
            touch('Move', distance / 2)
            touch('Move', distance)
            touch('End')
            check(day)
            settle()
        top = page.evaluate('scrollY')
        touch('Start')
        touch('Move', 0, -38)
        touch('Move', 5, -108)
        touch('End')
        page.wait_for_function('top=>scrollY>top+15', arg=top, timeout=2500)
        check(1)
        page.close()
    print('PASS touch tracking, short drag, cancellation, both directions, wrap, reduced motion and vertical scroll', flush=True)

def commitment_guide(page):
    guide = page.get_by_role('region', name='Before you commit.')
    for days, expected in [
        (14, ['Day 1', 'Days 2–4', 'Days 5–11', 'Days 12–14']),
        (30, ['Days 1–3', 'Days 4–9', 'Days 10–23', 'Days 24–30']),
        (7, ['Day 1', 'Day 2', 'Days 3–5', 'Days 6–7']),
    ]:
        choice = guide.get_by_role('button', name=f'{days} days', exact=True)
        choice.press('Enter')
        assert choice.get_attribute('aria-pressed') == 'true'
        assert guide.locator('ol span').all_text_contents() == expected
    assert guide.get_by_role('link', name='Preview day one').get_attribute('href') == '/begin'
    opened = guide.locator('details[open]')
    summaries = guide.locator('summary').all()
    assert opened.count() == 1 and summaries[0].evaluate('el=>el.parentNode.open')
    for summary in summaries[1:]:
        summary.press('Space')
        assert opened.count() == 1 and summary.evaluate('el=>el.parentNode.open')
    guide.get_by_text('Who can see my progress?', exact=True).press('Enter')
    assert opened.count() == 1
    assert guide.get_by_role('link', name='Wall of Quitters').get_attribute('href') == '/wall'
    proof = guide.get_by_text('What counts as proof?', exact=True)
    proof.click()
    assert opened.count() == 1
    guide.get_by_text('Weekend hikes newsletter · Day 3', exact=True).wait_for()
    proof.click()
    assert opened.count() == 0
    summaries[0].press('Enter')
    assert opened.count() == 1
    print('PASS sprint lengths, single-open questions, proof example and guide links', flush=True)

def landing_examples(page):
    page.get_by_role('heading', name='Give your idea a launch date.').wait_for()
    outreach = page.get_by_role('group', name='Sample outreach')
    for label, subject in [('Follow-up', 'How was the trail?'), ('Invitation', 'A short hike for Saturday')]:
        button = outreach.get_by_role('button', name=label)
        button.press('Enter')
        assert button.get_attribute('aria-pressed') == 'true'
        page.get_by_text(subject, exact=True).wait_for()
    assert page.get_by_role('main').get_by_role('link', name='Get users', exact=True).get_attribute('href') == '/get-users'
    print('PASS landing headline, outreach example switch and Get users link', flush=True)

def run(browser):
    swipe_cards(browser)
    sample_sprint(browser)
    keyboard(browser)
    card_motion(browser)
    hero_motion(browser)
    failures = []
    for width, theme in [(320,'light'),(768,'dark')]:
        ctx=browser.new_context(reduced_motion='reduce',color_scheme=theme,viewport={'width':width,'height':800})
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') and '/api/track/' not in r.request.url else r.abort())
        page=ctx.new_page()
        for path in ['/','/ideas','/begin','/get-users','/wall','/register','/terms','/privacy','/account','/link-expired','/unsubscribe','/admin','/missing-page','/score?idea=Prepare+a+week+of+piano+lessons']:
            page.goto(BASE+path,wait_until='load')
            page.wait_for_timeout(320)
            if width==320 and path in ['/','/ideas','/register','/get-users']:
                print(path, page.evaluate("""() => {
                  const all=performance.getEntriesByType('resource');
                  const kb=items=>Math.round(items.reduce((s,i)=>s+i.encodedBodySize,0)/1024);
                  return {scriptKiB:kb(all.filter(i=>i.name.includes('.js'))),fontsKiB:kb(all.filter(i=>i.name.includes('.woff2'))),requests:all.length}
                }"""),flush=True)
            failures.extend(audit(page,path))
            if path == '/':
                landing_examples(page)
                commitment_guide(page)
                failures.extend(audit(page, 'sprint guide expanded'))
        ctx.close()
    assert not failures, 'Review the local accessibility report above.'

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch()
        try:
            run(browser)
        finally:
            browser.close()
