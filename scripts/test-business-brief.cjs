const { test } = require('node:test');
const assert = require('node:assert/strict');
const { guideFor, guideContext } = require('../src/lib/business-guide.ts');
const { scoreChannels, recommend } = require('../src/lib/acquire/channels.ts');
const { savedBrief, goals, briefSchema } = require('../src/lib/acquire/brief.ts');
const { suggestions, strategyWeek } = require('../src/lib/acquire/strategy.ts');
const catalog = require('../prisma/ideas.public.json');
test('each current idea has a specific pilot and resources', () => {
  const pilots = new Set();
  for (const item of catalog) {
    const g = guideFor(item);
    assert.ok(g.matched, item.name);
    assert.ok(g.free && g.optional && g.costs && g.build && g.publish && g.venue);
    assert.ok(guideContext(item).includes(g.pilot));
    pilots.add(g.pilot);
  }
  assert.equal(pilots.size, catalog.length);
  const board = guideFor(catalog.find((x) => x.name === 'Niche job board'));
  assert.notEqual(board.audience, board.buyer);
});
test('future ideas can use research data', () => {
  const g = guideFor({
    name: 'New offer',
    category: 'TOOL',
    description: 'A sample',
    research: {
      buyer: 'Shop owners',
      equipment: 'Existing spreadsheet',
      trial: 'Compare two exports',
    },
  });
  assert.equal(g.buyer, 'Shop owners');
  assert.equal(g.needs, 'Existing spreadsheet');
  assert.equal(g.pilot, 'Compare two exports');
});
const input = {
  product: 'Scheduling for tutors',
  audience: 'Piano teachers',
  pricing: 'SUBSCRIPTION',
  stage: 'NO_USERS',
  userCount: 0,
  problem: 'Lesson times overlap',
  alternative: 'Paper calendars',
  idealUsers: 'Local music groups',
};
test('stored corrections drive recommendations, plans and outcomes across goals', () => {
  const metrics = new Set();
  for (const goal of goals) {
    const business = suggestions(input, {
      goal,
      buyer: 'School directors',
      channel: 'partners',
      venue: 'Arts council',
      offer: '$40 pilot',
      constraints: 'Only weekend workshops',
    });
    assert.deepEqual(savedBrief({ business }), business);
    const args = { ...input, business };
    const { primary } = recommend(scoreChannels(args));
    assert.equal(primary.channel, 'partners');
    for (const short of [true, false]) {
      const week = strategyWeek(args, primary.label, short);
      assert.equal(week.length, 7);
      assert.ok(week[0].description.includes('Only weekend workshops'));
      assert.ok(week[1].description.includes('School directors'));
      assert.ok(week[2].description.includes('$40 pilot'));
      assert.ok(week[3].description.includes('Arts council'));
      metrics.add(week[4].description);
    }
  }
  assert.equal(metrics.size, 4);
  assert.equal(savedBrief({}), undefined);
  assert.equal(briefSchema.safeParse({ ...suggestions(input), channel: 'other' }).success, false);
});

test('private replies stay private and a malformed day stays in its slot', async (t) => {
  const OpenAI = require('openai').default;
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'fixture-only';
  t.after(() => {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  });
  const task = {
    taskTitle: 'Send inquiry email to five fintech startups and log replies',
    taskDescription: 'Record all the replies and sent dates in a Google Sheet.',
    deliverable: 'A public CSV link to the Google Sheet containing all five rows',
    proofKind: 'URL', checks: [{ type: 'url_resolves' }], estimatedHours: 0.75,
  };
  let tasks = [task, {}, {
    ...task, taskTitle: 'Make a sample page', taskDescription: 'Publish one working page with a sample role.',
    deliverable: 'The public URL for your sample job board.',
  }, { ...task, taskTitle: 'Draft a private invitation email', deliverable: 'Share your draft URL' }];
  t.mock.method(OpenAI.Chat.Completions.prototype, 'create', async () => ({
    choices: [{ message: { content: JSON.stringify({ tasks }) } }],
  }));
  const { expandRange } = require('../src/lib/plan.ts');
  const out = await expandRange({ ideaText:'Job board',commitment:'A job board',skills:[],pace:'SLOW',
    budget:'ZERO',dailyMinutes:45 }, {titles:['Draft','Compare','Build','Review'],totalDays:4},0,4);
  assert.deepEqual(out.degraded,[2]);
  for (const i of [0,3]) {
    assert.equal(out.tasks[i].proofKind,'DOCUMENT');
    assert.deepEqual(out.tasks[i].checks,[{type:'min_words',count:20}]);
    assert.doesNotMatch(out.tasks[i].deliverable,/public CSV|Google Sheet/);
  }
  assert.equal(out.tasks[2].proofKind,'URL');
  tasks = [{ ...task, taskTitle: 'Draft workbook outline',
    taskDescription: 'Create the outline and provide a Google Docs URL.',
    deliverable: 'A shareable Google Doc URL with the workbook outline', proofKind: 'DOCUMENT' }];
  const offline = await expandRange({ ideaText:'Workbook',commitment:'Write an offline workbook',
    skills:[],pace:'SLOW',budget:'ZERO',dailyMinutes:45 }, {titles:['Outline'],totalDays:1},0,1);
  assert.equal(offline.tasks[0].taskTitle, 'Draft workbook outline');
  assert.deepEqual(offline.tasks[0].checks, [{type:'min_words',count:40}]);
  assert.match(offline.tasks[0].deliverable, /No link or upload/);
  assert.doesNotMatch(offline.tasks[0].taskDescription, /Google Docs URL/);
  const {campaignPlan}=require('../src/lib/acquire/plan.ts');
  tasks=[{title:'Check one published example',description:'Compare the free lesson with a published piano exercise.',
    deliverable:'A comparison of the two exercises',whyThisTask:'Identify a gap in the existing material.',
    proofType:'text',estimatedHours:0.5,checks:[{type:'min_words',count:20}]}];
  const week=await campaignPlan({...input,business:suggestions(input)}, {diagnosis:'Test',firstGoal:'Learn'},null,null,[]);
  assert.equal(week.days[0].title,tasks[0].title);
  assert.deepEqual(week.degraded,[2,3,4,5,6,7]);
});
