// Editorial starting hypotheses. No listing or interview is implied by these examples.
type Listing = {
  name: string;
  description: string;
  category: string;
  research?: unknown;
  workMode?: string | null;
};
type Kit = keyof typeof kits;
const kits = {
  document: [
    'LibreOffice Writer for the sample and PDF export',
    'An accessible PDF and an editable original',
    'Adobe InDesign for repeat print layouts once buyers ask for a printed edition',
    'a sample page with a preview and download terms',
  ],
  sheet: [
    'LibreOffice Calc for formulas and a worked example',
    'Representative inputs and a checked reference result',
    'A paid Typeform plan for automated intake if copying responses takes too long',
    'a read-only worked example and a link to request a copy',
  ],
  code: [
    'VS Code and local test fixtures for one working example',
    'A compatible test environment and permitted sample data',
    'A paid Render instance if the demonstration needs an always-on backend',
    'a demo page with sample input, output and setup notes',
  ],
  app: [
    'Penpot for a clickable prototype and a spreadsheet for manual delivery',
    'One realistic workflow and permission to test it',
    'A paid Supabase plan when customer data needs managed backups',
    'a short demo page with one invitation to try it',
  ],
  media: [
    'OBS for capture and Kdenlive for editing',
    'Rights to the source material and consent to publish',
    'Adobe Premiere Pro when a client requires a compatible editing project',
    'a before-and-after clip with a booking link',
  ],
  service: [
    'LibreOffice for the scope and a private delivery checklist',
    'A sample deliverable, agreed scope and turnaround',
    'A paid Calendly plan if coordinating appointments takes billable time',
    'a portfolio page with one example, scope and a quote request',
  ],
  board: [
    'LibreOffice Calc to track listings and expiry dates',
    'Permission to list each role and a working application link',
    'A paid job board host once manual posting takes too long',
    'a searchable page of current openings with a separate employer submission form',
  ],
  audience: [
    'LibreOffice for the first issue and a simple opt-in form',
    'Permission to contact readers and rights to republish material',
    'A paid Mailchimp plan for automated onboarding once readers return',
    'a public sample issue with an opt-in form',
  ],
  physical: [
    'Inkscape for a printable mock-up and Calc for unit costs',
    'A supplier quote, sample, packaging and delivery estimate',
    'A Shopify subscription if repeat orders justify a dedicated storefront',
    'a product page with dimensions, delivery area and sample photos',
  ],
} as const;
// Name prefix | daily user | purchaser (= self) | obstacle | current workaround | first deliverable | place to test | kit | cost dependency
const entries =
  `Outlined Chapter|Writers stuck on a first draft|=|Chapters stall after outlining|Scattered notes|Turn one outline into a timed chapter worksheet|writing accountability groups|document
Micro-SaaS|Store operators|Store owners|Weekly reports take repeated exports|CSV downloads|Turn one sample export into a scheduled stock report|merchant communities for the chosen platform|code|Check API access fees and commercial use before connecting a store.
AI Agent|Teams testing AI assistants|Product leads|Unsafe replies are hard to catch before release|Ad hoc test chats|Create ten harmless test cases with expected responses|AI product testing groups|document
Modern Terminal|Command-line developers|Developer tool maintainers|Terminal screens look inconsistent|Custom styles per command|Build a theme with a menu, progress bar and error state|terminal UI project forums|code
Youkti|Freelance B2B sales reps|=|Reps lose time deciding which lead to contact|Sorting leads by hand|Rank ten sample leads and explain each next action|sales operations communities|sheet
AI Layered|Social designers|Creative studio owners|One small revision requires recreating the image|Flattened exports|Make text and background independently editable in one mock-up|graphic design critique groups|app
AI Token|Developers using AI models|Engineering leads|Model spend is hard to forecast|Checking usage after billing|Compare two sample workloads using user-entered rates|developer cost discussions|sheet
AI-Assisted|Code reviewers|Engineering managers|Reviewing repeated changes slows releases|Manual pull request checklists|Annotate one sample change with three review questions|engineering productivity groups|code
AI-Generated|Video creators|Channel owners|Thumbnail revisions delay uploads|Reusing old artwork|Deliver three thumbnail concepts from one permitted still|creator feedback groups|media
Ancher|Technical writers|Documentation leads|Saved references take too long to format|Manual Markdown conversion|Publish one permitted article excerpt with working metadata|technical writing forums|document
Bento|Coding instructors|Bootcamp directors|Preparing code walkthroughs takes hours|Live screen sharing|Turn a licensed example project into one lesson and quiz|educator meetups for coding bootcamps|app
Chip|Electronics students|Lab instructors|Observations get lost between lab sessions|Paper notebooks|Create a labeled observation sheet for a classroom sample|electronics education forums|document
Chrome MV2|Browser extension developers|Extension publishers|Maintainers need a migration estimate|Reading release notes manually|Map one demo extension to a compatibility checklist|browser extension developer groups|code|Check store registration costs before a public release.
Chrome extension|Researchers with many tabs|=|Saving sources interrupts reading|Copying titles by hand|Export titles of explicitly selected tabs to a reading list|browser productivity communities|code|Check store registration fees before publishing.
Cohort|First-time course participants|=|Self-paced learners rarely finish a project|Watching tutorials alone|Teach one live workshop with a finished example|course creator communities and alumni groups|service
Cold-email|Independent shops|Shop owners|Product pages miss clear buying instructions|Writing copy in spare time|Rewrite one product page with permission|local retailer associations|service
Cosmic|Plugin developers|Startup technical leads|Setting up an integration takes repeated boilerplate|Copying an older project|Connect a demo plugin to one mock data endpoint|Cosmic developer communities|code
DIY Home|Homeowners tracking energy use|=|Household usage changes are hard to explain|Comparing bills by eye|Create a bill comparison worksheet without electrical work|home efficiency groups|sheet
Data set|Market researchers|Research team leads|Cleaning public data delays analysis|Manual spreadsheet cleanup|Package 25 licensed records with provenance and a data dictionary|industry analyst communities|sheet|Check redistribution rights and license fees before selling.
Dataset|Data engineers|Data team leads|Dataset releases lack consistent documentation|Manual file packaging|Produce a versioned sample archive and validation summary|data engineering forums|code
Declutr|Linux desktop users|=|Downloads are hard to sort|Manual folder cleanup|Show a reversible sorting preview using test files|Linux desktop forums|code
DeepSeek Plugin Boilerplate|Integration developers|Engineering leads|Connecting a model requires repetitive setup|Copying previous integrations|Show a minimal plugin with a simulated model response|model integration developer groups|code|Live inference may incur usage charges. Set a cap before testing.
DeepSeek Plugin Marketplace|AI developers|Teams evaluating plugins|Finding compatible plugins is slow|Searching scattered listings|Compare five permitted plugins with compatibility notes|AI tooling communities|app
Dial-Flash|Film photographers|=|Matching vintage flash dials takes trial shots|Printed exposure tables|Reproduce one camera manual example and verify the result|analog photography groups|sheet
Directory|Independent consultants|=|Choosing software takes too much research|Opening dozens of comparison tabs|Compare five tools for one recurring client task|consultant peer groups|audience
Driving Instructor|Independent instructors|Driving school owners|Industry changes are hard to follow|Checking several news sites|Write one regional update linking to original notices|driving instructor associations|audience
EnclaveTouch|Mac developers|IT administrators|Repeated authentication disrupts work|Repeated prompts|Document a supported signing workflow with all security checks intact|Mac administration groups|document|A compatible Mac is needed for device testing.
Event-Focused|Event coordinators|Event organizers|Session bookings conflict with schedules|Manual attendee spreadsheets|Demonstrate one session with limited slots and confirmation|event organizer communities|app|Check calendar API plan limits for live bookings.
Field|Residential solar technicians|Solar company owners|Invoice details get lost after site visits|Handwritten job notes|Make one sample invoice from parts, travel and labor|solar contractor associations|sheet
Freelance Invoice|Independent freelancers|=|Repeatedly drafting invoices wastes billable time|Editing old documents|Create an invoice and matching polite payment reminder|freelance business groups|document
Freelance Photographer|Event photographers|Studio owners|Important shots get missed on busy days|Notes in chat threads|Build one wedding timeline with a printable shot checklist|wedding photographer communities|sheet
Freight|Dispatchers|Small fleet owners|Load details get retyped across handoffs|Several spreadsheets|Generate one driver sheet from a fictional dispatch record|fleet operator forums|sheet
Garden Soil|Home gardeners|=|Test readings are hard to compare between beds|Photos of test strips|Log sample readings and chart changes by bed|gardening clubs|app|Physical testing requires a compatible kit or existing readings.
Generator|Licensed electrical contractors|Electrical firm owners|Site surveys omit key documentation|Loose survey notes|Make a survey document organizer for licensed review only|electrical contractor associations|document|Qualified professional review is needed before field use.
HN Sentiment|Product researchers|Product leads|A few loud comments distort feedback|Reading threads manually|Compare quoted themes and counts from one public discussion|product research communities|sheet
Honoraria|Visiting academics|University administrators|Payment documentation is scattered|Searching old receipts|Organize a sample honorarium and questions for a tax professional|faculty administration groups|sheet|Budget for qualified review before offering tax calculations.
Hyperprobe|Operations engineers|Engineering leads|Teams struggle to explain debugging workflows|Unstructured internal notes|Document one local demonstration with a rollback checklist|developer operations meetups|document
Inheritance|People organizing inherited assets|=|Preparation for a professional consultation feels overwhelming|Loose statements|Build a private document checklist for an adviser meeting|estate administration education groups|document
Inline AI|Collaborative writing teams|Team leads|Decisions disappear after brainstorming|Copying chat transcripts|Export one consented sample session into dated decisions|collaborative writing communities|code
Language Server|Editor plugin developers|Tooling leads|Inspecting language metadata takes custom exports|Manual log parsing|Export symbols from a toy project to a local table|editor extension forums|code
Lens Edge|Photographers renting vintage lenses|Rental shop managers|Lens condition is difficult to compare over time|Unsorted inspection photos|Create a side-by-side condition log for one lens|camera rental networks|sheet
Local Event|Community event planners|Event organizers|Permit deadlines are easy to miss|Calendar reminders|Track three public deadlines for one city with source links|local venue networks|sheet
Lockscreen|Phone users|=|Custom lock screen messages get cropped|Manual image editing|Preview three text layouts for one device size|phone customization groups|app
Micro-Course|Developers learning a niche API|Developer education leads|New users quit before a working request|Reading long reference pages|Teach one working request with simulated responses|API developer forums|document
Niche job|Specialist job seekers|Hiring managers|Relevant openings are buried in broad listings|Searching many job boards|Curate five current roles and offer a featured listing|specialist professional associations|board
Notion|Freelance project managers|=|Client deadlines sit in separate places|Multiple lists|Create a reusable client board with one completed example|Notion creator groups|document
Nut-Bearing|Orchard volunteers|Garden educators|New volunteers struggle to record tree traits|Unlabeled photos|Create a visual field sheet for observation only|orchard clubs|document
Onepin|Store content editors|Ecommerce owners|Narrating product updates takes repeated recording|Recording each update manually|Generate a sample narration from three fictional product fields|merchant accessibility forums|code|Check voice licensing and per-request fees before live narration.
Package Manager|Developers choosing dependencies|Technical leads|Dependency popularity is hard to compare|Checking package pages manually|Chart adoption of three packages with dates and caveats|open source maintainer forums|sheet
Paid newsletter|Industry professionals|Team managers|Tracking industry news consumes working hours|Reading multiple feeds|Write one issue with three changes and their consequences|trade association newsletters|audience
Passkey|People signing in|Product owners|Sign-in friction is hard to pinpoint|Reviewing support tickets|Walk through an authorized demo and report accessibility obstacles|product design groups|service
Personal Context|Researchers switching workspaces|=|Notes are fragmented between devices|Copying notes manually|Show an opt-in export and import using dummy notes|personal knowledge communities|code
Print-on-demand|Fans of one subculture|=|Existing merchandise misses a specific interest|Buying generic designs|Test one original design and calculate margin after shipping|creator markets and niche fan groups|physical|Budget for a sample, fulfillment, returns and shipping before accepting orders.
Productised|Founders preparing a launch|=|Open-ended design projects take too long|Hiring by the hour|Deliver a fixed-scope landing page redesign with one revision|founder critique groups|service
Publicit|Retail store managers|Shop owners|Seasonal promotions are inconsistent|Rewriting ads for each channel|Draft one seasonal offer across three formats|local merchant associations|document|Actual ad campaigns need an approved budget. Test organic posts first.
REIT|People learning about property funds|Financial educators|Cash-flow terminology is confusing|Reading annual reports alone|Explain a fictional statement with a glossary|investor education communities|sheet
Root-Exploit|Mobile device administrators|IT managers|Teams need clear device maintenance records|Manual inventory notes|Prepare a defensive update-status checklist using fictional devices|enterprise device management groups|document
Rust-to-JS|Web developers|Engineering managers|Teams cannot estimate porting effort|Manual compatibility checks|Compare expected outputs from one toy function in both environments|Rust web development forums|code
SQLite|Analysts using local databases|Small data teams|Inspecting a file requires desktop setup|Installing a database viewer|Show a read-only view using a synthetic dataset|data analyst communities|app
Session Flake|QA engineers|Test engineering leads|Intermittent failures are difficult to group|Manually rerunning tests|Group sample test results by failure frequency|test automation communities|code
Short-form|Viewers learning one skill|Relevant sponsors|Long tutorials bury useful steps|Skipping through long videos|Record three short demonstrations of one skill|topic-specific video communities|media
Skill-File|Mobile learners|=|Practice sessions go unrecorded|Unstructured phone notes|Create a mobile practice log with a weekly reflection|study accountability groups|document
Slack|Team members searching old decisions|Workspace administrators|Decisions disappear into busy channels|Manual copying|Create an opt-in digest from an approved test channel|workspace administrator forums|code|Check workspace export permissions, plan restrictions and hosting costs.
Software Team|Delivery teams|Engineering managers|Handoffs lack clear ownership|Meeting notes|Map one release from request to acceptance with named roles|engineering leadership communities|document
Solo Solar|Independent solar installers|=|Parts and labor get missed on invoices|Reusing the previous invoice|Calculate one sample installation invoice with an itemized parts list|solar installer forums|sheet
Standardised|Renovation crews|Renovation contractors|Job site notices vary between crews|Making signs from scratch|Mock up a site notice for professional review|contractor networks|physical|Allow for local compliance review, printing and materials.
UK Driving|Driving instructors|Driving school owners|Rescheduling causes double bookings|Texts and paper calendars|Demonstrate one cancellation and rebooking with a sample diary|UK driving instructor groups|app
Unite|Web developers|Independent app publishers|Desktop demos require repeated packaging|Manual demo builds|Package an owned demo page for local evaluation|Mac developer communities|code|Mac hardware and distribution credentials may be required for public releases.
VB-Notes|Developers with Markdown notes|=|Exact keyword searches miss related notes|Folder search|Find three related notes in a synthetic example folder|VS Code productivity forums|code|Hosted embeddings may cost money. Test with a local index first.`
    .split('\n')
    .map((line) => line.split('|'));

const buildSteps: Record<Kit, string> = {
  document:
    'Outline one repeatable task. Fill in a complete example, then duplicate it with blanks. Export a PDF and ask someone to use it without instructions.',
  sheet:
    'Separate input cells from calculations. Add one completed example and a blank copy. Test empty fields and check the totals against a hand calculation.',
  app: 'Sketch the input, the action and the result. Connect those three screens and deliver the result manually. Automate only the step testers repeat.',
  code: 'Define a sample input and expected output. Implement one path locally, handle an invalid input and have another person reproduce the result from a clean setup.',
  media:
    'Agree on the audience and usage rights. Produce one rough cut, check it on a phone, collect one round of feedback and export the final format.',
  service:
    'Set the scope, deadline and acceptance criteria in writing. Deliver one example, collect feedback and turn repeated work into a checklist.',
  board:
    'Choose one role and region. Check employer permission, location, pay and closing dates. Publish a sample list, test each application link and set a weekly expiry reminder.',
  audience:
    'Interview three readers about what they missed last week. Verify original sources, write a short sample and invite readers to opt in for the next edition.',
  physical:
    'Mock up one size. Get a sample quote and check the materials and finish. Calculate delivered cost before committing to inventory.',
};
export function guideFor(idea: Listing) {
  const market = idea.research as {
    buyer?: string;
    equipment?: string;
    trial?: string;
    problem?: string;
  } | null;
  const row = entries.find(([prefix]) => idea.name.startsWith(prefix!));
  const local = idea.workMode === 'local' || idea.workMode === 'hybrid';
  const kit = (row?.[7] ??
    (local ? 'service' : idea.category === 'SAAS' ? 'app' : 'document')) as Kit;
  const [free, needs, optional, publish] = kits[kit];
  const audience = row?.[1] || market?.buyer || 'People currently doing this task manually';
  const buyer = row?.[2] === '=' ? audience : row?.[2] || market?.buyer || audience;
  const problem = row?.[3] || market?.problem || 'The current way of doing this takes too long';
  const alternative = row?.[4] || 'Manual work or an existing service';
  const pilot =
    row?.[5] ||
    market?.trial ||
    'Deliver one example of ' + idea.name + ' by hand for a willing tester';
  const venue =
    row?.[6] ||
    (local ? 'nearby trade groups and local partners' : 'professional groups for ' + audience);
  const costs =
    row?.[8] ||
    'No paid software required for this sample with existing equipment. Check licenses and transaction fees before selling.';
  const offer =
    kit === 'board'
      ? 'Offer hiring managers a fixed fee for a clearly labeled featured vacancy after you can demonstrate relevant applicant traffic'
      : kit === 'audience'
        ? 'Test a paid issue, placement or sponsorship'
        : kit === 'service'
          ? 'Quote one fixed fee with a revision limit'
          : kit === 'physical'
            ? 'Quote a unit price including delivery and returns'
            : kit === 'app' || kit === 'code'
              ? 'Offer a paid pilot before charging for ongoing access'
              : 'Sell one copy with a clear usage license';
  return {
    build: buildSteps[kit],
    audience,
    buyer,
    problem,
    alternative,
    pilot,
    venue,
    free,
    needs: market?.equipment || needs,
    optional,
    publish,
    costs,
    offer,
    matched: Boolean(row),
  };
}
export function guideContext(idea: Listing) {
  const g = guideFor(idea);
  return [
    'Working hypotheses only. Defer to the founder’s corrections.',
    'User: ' + g.audience,
    'Buyer: ' + g.buyer,
    'Verify: ' + g.problem,
    'Pilot: ' + g.pilot,
    g.build,
    'Resources: ' + g.needs + '; ' + g.free,
    g.costs,
    'Publish: ' + g.publish,
    'Reach: ' + g.venue,
    g.offer,
  ].join('\n');
}
