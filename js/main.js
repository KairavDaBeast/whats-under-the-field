/* Scroll story, props, presenter controls, press box. Talks to js/stadium.js through window.StadiumScene. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduced = document.documentElement.classList.contains('reduce-motion'); // set in index.html: the viewer's own choice, not the computer's setting
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');

  // ---------- citations ----------
  // In-text MLA 9 forms, one per works-cited entry (key = the entry's id "ref-KEY" in the spec book).
  // Entries that start with a title use the shortened title. The three State Auditor reports share one title,
  // so their in-text form adds the publication year in square brackets.
  const FSAR = '<i>Financial Statements</i>';
  const IN = {
    'affordable-seats': '"Affordable Seats"', bhc: 'BHC Consultants and Property Counselors', black: 'Black', boyanton: 'Boyanton',
    bradbury: 'Bradbury et al.', 'branch-letter': 'Branch, Richards &amp; Co., Letter', 'branch-exhibit': 'Branch, Richards &amp; Co., <i>Report</i>',
    brunner: 'Brunner', coates: 'Coates and Humphreys', 'cic-mitigation': '"Community Involvement"', condotta: 'Condotta', crowley: 'Crowley',
    diversity: '"Diversity Program"', 'fs-audit-2022': FSAR + ' [2022]', 'fs-audit-2024': FSAR + ' [2024]', 'fs-audit-2026': FSAR + ' [2026]',
    'fg-pbr': 'First &amp; Goal', florio: 'Florio', graham: 'Graham', horn: 'Horn et al.', joshi: 'Joshi et al.', livable: '<i>Livable South Downtown</i>',
    'miner-downes': 'Miner and Downes', noll: 'Noll and Zimbalist', nurturing: '"Nurturing the Community"', packer: 'Packer', 'project-budget': '"Project Budget"',
    'rcw-36102': '"RCW 36.102.060"', 'rcw-43020': '"RCW 43.99N.020"', 'rcw-43060': '"RCW 43.99N.060"', schaefer: 'Schaefer', 'seattle-six': '"Seattle to Host"',
    sres610: 'United States, Congress, Senate', 'voters-pamphlet': '<i>Voters Pamphlet</i>',
    'img-pioneer': 'Mabel, <i>Seattle - Pioneer Square Park 02</i>', 'img-cid': 'Mabel, <i>Seattle - Chinatown Gate 11</i>', 'img-sodo': 'Mabel, <i>Seattle - Sodo Rail Yard 02</i>',
    'img-port': 'Ramirez', 'img-naip': 'United States, Department of Agriculture',
    'img-kc-1936': 'King County GIS Center [1936]', 'img-kc-1998': 'King County GIS Center [1998]', 'img-kc-2000': 'King County GIS Center [2000]',
    'img-kc-2002': 'King County GIS Center [2002]', 'img-kc-2025': 'King County GIS Center [2025]',
  };
  // c('crowley') -> (Crowley) ; c('miner-downes', '30') -> (Miner and Downes 30). The button opens the spec book at that entry.
  const c = (k, pg) => `<button type="button" class="cite" data-ref="${k}">(${IN[k]}${pg ? ' ' + pg : ''})</button>`;
  const cn = (k) => `<button type="button" class="cite" data-ref="${k}">${IN[k]}</button>`; // no parentheses: for (A; B)
  // A button is an atomic inline, so the full stop after a citation could wrap to the next line by itself.
  // glueCites wraps each citation and the punctuation that follows it in one no-wrap span.
  function glueCites(root) {
    $$('.cite', root || document).forEach((b) => {
      const n = b.nextSibling;
      if (b.parentNode.classList.contains('cz') || !n || n.nodeType !== 3) return;
      const m = /^[.,;:)\]]+/.exec(n.nodeValue);
      if (!m) return;
      const w = document.createElement('span');
      w.className = 'cz';
      b.parentNode.insertBefore(w, b);
      w.appendChild(b);
      w.appendChild(document.createTextNode(m[0]));
      n.nodeValue = n.nodeValue.slice(m[0].length);
    });
  }
  // plain text for the 3D scoreboard: drop the citation buttons and any markup
  const plain = (h) => h.replace(/<button[^>]*class="cite"[\s\S]*?<\/button>/g, '').replace(/<[^>]+>/g, '').replace(/\s+([.,])/g, '$1').replace(/\s{2,}/g, ' ').trim();

  // ---------- data ----------
  // Scoreboard: promises written into the 1997 law / voters' pamphlet vs what the sources show.
  // g = who the promise was for (index into GROUPS); the rows are kept in group order.
  const GROUPS = ['The team, fans and taxpayers', 'Workers, youth and the neighborhoods', 'The state'];
  // Every fact in the evidence ends with its own citation; wording was checked against each source in Nov. 2026.
  const SCORE = {
    rows: [
      { g: 0, short: 'Keep the Hawks in Seattle', result: 'Still the home team · Super Bowl LX champs', verdict: 'KEPT', keys: ['pce'],
        ev: `Voters were told that a yes vote kept the team in Seattle and that with a no vote Allen would not buy it ${c('schaefer')}. The 1997 law let the state sell bonds only if the team made a binding promise to play its home games in the stadium for at least as long as the bonds lasted ${c('rcw-43020')}. The stadium formally opened on July 20, 2002 ${c('crowley')}. The bonds were paid off in January 2021 ${c('fs-audit-2024', '12')}, and the stadium is still the home field of the Seahawks ${c('fs-audit-2026', '11')}. The Seahawks won Super Bowl LX 29–13 on Feb. 8, 2026 ${c('sres610')}. In August 2026 NFL owners approved the sale of the team to a group led by Vinod Khosla for a record $9.612 billion ${c('florio')}. The lease runs until 2032, and First &amp; Goal can extend it three times by ten years each ${c('fs-audit-2026', '28')}.` },
      { g: 0, short: 'Public pays no more than $300M', result: 'Capped at $300M · bonds paid off 2021', verdict: 'KEPT', keys: ['wxt'],
        ev: `The public share could not go over $300 million from all state and local sources, and First &amp; Goal had to pay any cost above the $430 million budget ${c('fs-audit-2024', '22')}. First &amp; Goal's share of the budget was $130 million ${c('project-budget')}.When public money came in above the limit, the stadium authority paid the last $4 million back to the state on March 31, 2003 ${c('fs-audit-2024', '16')}. The bonds were paid off in January 2021 ${c('fs-audit-2024', '12')}.` },
      { g: 0, short: 'Football, soccer, shows', result: 'Three home teams · 62 events in the hall', verdict: 'KEPT',
        ev: `Referendum 48 described an open-air stadium for NFL football and for Olympic and World Cup soccer, plus an exhibition center ${c('voters-pamphlet', '5')}. The event center was dedicated in October 1999 ${c('fs-audit-2024', '10')}, and it held 62 events with about 411,000 in attendance in the twelve months that ended March 31, 2026 ${c('branch-exhibit', '2, 6')}. The stadium is the home field of the Seahawks, Sounders FC and OL Reign ${c('fs-audit-2024', '11')}. In February 2024 the stadium announced that Seattle would host six World Cup matches in 2026 ${c('seattle-six')}.` },
      { g: 0, short: '10% of seats at low prices', result: 'Met: 12.23% of seats in 2025', verdict: 'KEPT', keys: ['wxt'],
        ev: `The 1997 law says at least 10% of the seats at the team's home games must be offered at an "affordable" price, which it defines as the average of the lowest ticket prices charged by the other NFL teams ${c('rcw-43020')}. The stadium authority's page gives the same rule ${c('affordable-seats')}. For the 2025 season First &amp; Goal counted 12.23% of seats in that group, with 4.32% sold as $85 season tickets and 7.91% as single-game seats priced from $25 to $157, and an outside accounting firm tested the math and agreed ${c('branch-letter')}. The catch is how the price is set. The average lowest NFL price that season was $87.12 a seat for season tickets and $157.74 for single games, so a $157 ticket still counted as affordable ${c('branch-letter')}.` },
      { g: 1, short: 'Jobs and fair contracts', result: '$81M to minority- and women-owned firms', verdict: 'PARTLY KEPT', keys: ['wxt'],
        ev: `The law put stadium construction under the state's prevailing wage rules and under the county's goals for women and minority business participation, and it told the team's company to hire local residents "to the extent feasible" ${c('rcw-36102')}. The stadium authority says over $81 million in contracts went to minority and women business enterprises during construction ${c('diversity')}. A trade magazine put it at $81 million to some 116 of these firms and said apprentices reached 19% of construction jobs, which beat the builders' own goal of 15% ${c('nurturing')}. I could not find the county's goal or a count of neighborhood residents who were hired in any of these sources, so I marked this row partly kept. In 2022 First &amp; Goal reported a record $4.4 million spent with these firms and 116 individual local hires ${c('fg-pbr', '4')}.` },
      { g: 1, short: '$10M+ for youth athletic fields', result: '$10M paid in · 2023 plan to tap the fund', verdict: 'PARTLY KEPT',
        ev: `First &amp; Goal paid $10 million into the state's Youth Athletic Facility Grant Fund when the lease and development agreements were signed ${c('fs-audit-2026', '22')}. State law also sends stadium account money that is not needed for the bonds into the youth athletic facility account ${c('rcw-43060')}. In April 2023 both the state Senate and House budget proposals set aside $24 million for 11 minor league stadium and ball field projects, and the Senate version would have paid for them out of the youth athletics fund ${c('brunner')}. That article only covers the proposals, so it cannot show what the final budget did ${c('brunner')}.` },
      { g: 1, short: '$10M to ease neighbor impacts', result: '$6.1M documented · ended 2006', verdict: 'PARTLY KEPT', keys: ['wxt'],
        ev: `The law told the team's company to work with the surrounding areas on the stadium's impacts and to put at least $10 million into mitigation ${c('rcw-43020')}. The South Downtown Foundation was set up in 1999 to manage $6 million in mitigation money from First &amp; Goal ${c('graham')}. It used $6.1 million on more than 100 community projects before it dissolved in March 2006 ${c('cic-mitigation')}. I did not find an itemized record for the rest of the $10 million in these sources. In a 2007 report for the city, people who were interviewed said events filled the area's parking and that sports fans tended not to shop at local businesses in the Chinatown-International District and Little Saigon ${c('bhc', '21')}.` },
      { g: 1, short: 'Boost SODO & Pioneer Square', result: 'Little new development nearby', verdict: 'PARTLY KEPT', keys: ['wxt', '5b'],
        ev: `During the 2026 World Cup, restaurants and bars near the stadium got the most business, according to Visit Seattle ${c('boyanton')}. But a 2006 city report said the stadium area had not seen much new development since the stadium was built ${c('livable', '11')}. Homes near the site were valued slightly lower after the vote ${c('miner-downes', '24')}, and condo values within a mile fell after the Sounders joined MLS in 2009 ${c('joshi')}. The 2025 law that would have allowed housing next door was ruled invalid and then repealed ${c('black')}. This fits the research on other cities, where a survey of more than 130 studies found very limited local economic effects from teams and stadiums ${c('bradbury')}, and a 2008 review found almost no measurable effect on local jobs, income or taxes ${c('coates', '302')}.` },
      { g: 2, short: 'State gets 10% if team is sold', result: 'Sale approved 2026, after the window closed', verdict: 'TECHNICALITY', keys: ['pce'],
        ev: `The law gave the state a right to 10% of the sale price if a majority of the team was sold within 25 years of the date the bonds were issued ${c('rcw-43020')}, and the voters' pamphlet listed the same condition ${c('voters-pamphlet', '6')}. The first bonds were sold on May 1, 1999, so the state's share ended on May 2, 2024 ${c('condotta')}. NFL owners approved the sale in August 2026 for a record $9.612 billion ${c('florio')}. That was more than two years after the window closed, so by these dates the clause no longer applied (${cn('condotta')}; ${cn('florio')}).` },
    ],
    bottom: `The Seahawks still play here, the public share stayed capped at $300 million and the bonds were paid off in January 2021 ${c('fs-audit-2024', '11, 12, 22')}. The neighborhoods got the least. Homes near the site were valued slightly lower after the vote ${c('miner-downes', '24')}, which fits the very limited local effects economists find in other cities ${c('bradbury')}. The stadium's taxes, $25,149,843 in FY2025, can only be spent on major work at the stadium and event center ${c('fs-audit-2026', '12')}. In May 2026 council members said industry and housing interests still needed a deal for the land next door ${c('black')}.`,
  };
  const ANSWER = `The stadium did little for economic activity and community development in SODO and Pioneer Square. The neighborhoods got a $6.1 million fund that ended in 2006 ${c('cic-mitigation')}, and a 2006 city report said the stadium area had not seen much new development since the stadium was built ${c('livable', '11')}. The promises to the team and the taxpayers were kept (rows 01 to 04).`;

  // Map neighborhoods: photo + note shown when tapped. [image, alt, note, license, photo key]
  const HOODS = {
    pioneer: ['img/pioneer.jpg', 'Pioneer Square park with its iron pergola and the Smith Tower', `<b>Pioneer Square.</b> A 2006 city report said it had added only about 100 new homes since 1994, much slower than the city's target ${c('livable', '21')}.`, 'CC BY-SA 3.0', 'img-pioneer'],
    cid: ['img/cid.jpg', 'The Historic Chinatown Gate on South King Street', `<b>Chinatown-International District.</b> People interviewed for a 2007 report said sports fans tend not to shop at local businesses here or in Little Saigon ${c('bhc', '21')}.`, 'CC BY-SA 3.0', 'img-cid'],
    sodo: ['img/sodo.jpg', 'Rail tracks and warehouses in SODO with the downtown skyline behind', `<b>SODO.</b> A 2023 city law allowed hotels in the stadium area but no housing, and that lasted until the March 2025 vote ${c('packer')}.`, 'CC BY-SA 3.0', 'img-sodo'],
    port: ['img/port.jpg', 'A container crane in front of the stadium', `<b>Port of Seattle.</b> The Port asked the mayor to veto the 2025 plan to allow housing near the stadiums ${c('packer')}.`, 'CC BY 2.0', 'img-port'],
  };

  // ---------- works cited (MLA 9), one list ----------
  // kind: P = primary (made at the time by the people or agencies involved), S = secondary (later analysis).
  // use / lim = the "Why this source · limits" notes written for the proposal sources.
  const A = (url, show) => `<a href="${url}" target="_blank" rel="noopener">${show || url.replace(/^https:\/\//, '')}</a>`;
  const PSA = '<i>Washington State Public Stadium Authority</i>';
  const SAO = (arn) => A(`https://portal.sao.wa.gov/ReportSearch/Home/ViewReportFile?arn=${arn}&amp;isFinding=false&amp;sp=false`);
  const RCW = (n) => A(`https://app.leg.wa.gov/RCW/default.aspx?cite=${n}`);
  const SOURCES = [
    { key: 'affordable-seats', kind: 'P', mla: `"Affordable Seats." ${PSA}, n.d., ${A('https://stadium.org/public-benefits/affordable-seats/')}. Accessed 3 Oct. 2026.` },
    { key: 'bhc', kind: 'S', mla: `BHC Consultants, LLC, and Property Counselors. <i>An Assessment of Real Estate and Economic Conditions in South Downtown Neighborhoods</i>. City of Seattle, Department of Planning and Development, Jan. 2007, ${A('https://www.seattle.gov/documents/Departments/OPCD/Vault/SouthDowntown/RealEstateEconomicReport.pdf')}. Accessed 1 Oct. 2026.`,
      use: 'An outside look at the neighborhoods around the stadium. In its interviews, people said events fill the area\'s parking and that sports fans tend not to shop at local businesses in the Chinatown/International District and Little Saigon (p. 21). It also compares land values and the pace of development with other downtown neighborhoods.',
      lim: 'The city hired the consultants to plan future development, so the report is mostly about what could be built. The interviews were informal and were not a statistically valid sample (p. 17). Written in 2007, only five years after the stadium opened.' },
    { key: 'black', kind: 'P', mla: `Black, Nicole. "State Umpires Bench SoDo Housing Play by Seattle Council." <i>Hoodline</i>, 13 May 2026, ${A('https://hoodline.com/2026/05/state-umpires-bench-sodo-housing-play-by-seattle-council/')}. Accessed 1 Oct. 2026.`,
      use: 'Shows how the housing story ended: the Growth Management Hearings Board ruled the ordinance invalid in November, and the council voted to repeal it on May 12, 2026.',
      lim: 'A short local news article and the only 2026 source on the housing fight, so it cannot say what the council plans next. Hoodline marks it "AI Assisted" next to the byline, so its dates should be checked against the council\'s own record.' },
    { key: 'boyanton', kind: 'P', mla: `Boyanton, Megan Ulu-Lani. "FIFA World Cup in Seattle Delivered $889M Economic Boost, Report Says." <i>The Spokesman-Review</i>, 22 Sept. 2026, ${A('https://www.spokesman.com/stories/2026/sep/22/fifa-world-cup-in-seattle-delivered-889m-economic-/')}. Originally published in <i>The Seattle Times</i>. Accessed 3 Oct. 2026.` },
    { key: 'bradbury', kind: 'S', mla: `Bradbury, John Charles, et al. "The Impact of Professional Sports Franchises and Venues on Local Economies: A Comprehensive Survey." <i>Journal of Economic Surveys</i>, vol. 37, no. 4, 2023, pp. 1389–431, ${A('https://doi.org/10.1111/joes.12533', 'https://doi.org/10.1111/joes.12533')}. Accessed 14 Nov. 2026.`,
      use: 'A survey of more than 130 studies over 30+ years. Recent studies continue to find very limited local economic impacts.',
      lim: 'Covers teams and venues across the United States and Canada, with nothing on Seattle by itself. Two authors also wrote the 2008 anti-subsidy paper, so watch for a one-sided view.' },
    { key: 'branch-letter', kind: 'P', mla: `Branch, Richards &amp; Co., P.S. Letter to John Marchione on First &amp; Goal Inc.'s compliance with the affordable priced seats provision, 2025 football season. Washington State Public Stadium Authority, 14 July 2026, ${A('https://stadium.org/wp-content/uploads/2026/09/1-Final-AP-Seats-Report-DB.pdf')}. Accessed 3 Oct. 2026.` },
    { key: 'branch-exhibit', kind: 'P', mla: `Branch, Richards &amp; Co., P.S. <i>Report on Exhibition Center Statement of Revenues, Expenses and Net Profits for the Twelve Months Ended March 31, 2026</i>. Washington State Public Stadium Authority, 6 Aug. 2026, ${A('https://stadium.org/wp-content/uploads/2026/09/1-FY25-PSA-CSF-Report-for-PSA.pdf')}. Accessed 3 Oct. 2026.` },
    { key: 'brunner', kind: 'P', mla: `Brunner, Jim. "WA Looks to Tap Youth Athletic Funds for Minor League Stadium Upgrades." <i>The Seattle Times</i>, 21 Apr. 2023, ${A('https://www.seattletimes.com/seattle-news/politics/wa-looks-to-tap-youth-athletic-funds-for-minor-league-stadium-upgrades/')}. Accessed 3 Oct. 2026.` },
    { key: 'coates', kind: 'S', mla: `Coates, Dennis, and Brad R. Humphreys. "Do Economists Reach a Conclusion on Subsidies for Sports Franchises, Stadiums, and Mega-Events?" <i>Econ Journal Watch</i>, vol. 5, no. 3, Sept. 2008, pp. 294–315, ${A('https://econjwatch.org/articles/do-economists-reach-a-conclusion-on-subsidies-for-sports-franchises-stadiums-and-mega-events')}. Accessed 1 Oct. 2026.`,
      use: 'Reviews what economists have published and finds almost no measurable effect of pro sports facilities on local jobs, income or taxes (pp. 302, 310). Those were the main arguments stadium supporters used.',
      lim: 'From 2008 and about the whole country, so it misses Lumen Field\'s last 18 years and never mentions SODO or Pioneer Square. It argues one side, so I use it to understand that viewpoint and I do not treat it as proof about Seattle.' },
    { key: 'cic-mitigation', kind: 'P', mla: `"Community Involvement &amp; Mitigation." ${PSA}, n.d., ${A('https://stadium.org/public-benefits/community-involvement-mitigation/')}. Accessed 1 Oct. 2026.`,
      use: 'Source for the South Downtown Foundation, which was formed in 1999, used $6.1 million on 100+ community projects and dissolved in March 2006.',
      lim: 'The Public Stadium Authority has a reason to present its program positively, and the page has no author or date. It names the Duwamish, the Chinatown/International District and Pioneer Square, and it never uses the name SODO.' },
    { key: 'condotta', kind: 'P', mla: `Condotta, Bob. "Why a Sale of the Seahawks Is Unlikely before May 2024." <i>The Seattle Times</i>, 22 June 2022, ${A('https://www.seattletimes.com/sports/seahawks/why-a-sale-of-the-seahawks-is-unlikely-before-may-2024/')}. Accessed 3 Oct. 2026.` },
    { key: 'crowley', kind: 'S', mla: `Crowley, Walt. "Washington Voters Approve Funding for New Seahawks Stadium on June 17, 1997." <i>HistoryLink.org</i>, 22 Sept. 2001, ${A('https://www.historylink.org/File/3582')}. Accessed 1 Oct. 2026.`,
      use: 'Where the timeline starts: the failed 1995 bond issue, the threat to sell or move the team, Allen\'s $100 million and his promise to cover overruns, the $300 million public package, the 2000 implosion and the 2002 opening.',
      lim: 'It is about the vote and the construction and says nothing about the neighborhoods.' },
    { key: 'diversity', kind: 'P', mla: `"Diversity Program." ${PSA}, n.d., ${A('https://stadium.org/public-benefits/diversity-program/')}. Accessed 3 Oct. 2026.` },
    { key: 'fs-audit-2022', kind: 'P', mla: `<i>Financial Statements Audit Report: Washington State Public Stadium Authority, July 1, 2019 through June 30, 2021</i>. Report no. 1029723, Office of the Washington State Auditor, 20 Jan. 2022, ${SAO('1029723')}. Accessed 15 Nov. 2026.` },
    { key: 'fs-audit-2024', kind: 'P', mla: `<i>Financial Statements Audit Report: Washington State Public Stadium Authority, July 1, 2021 through June 30, 2023</i>. Report no. 1034115, Office of the Washington State Auditor, 5 Feb. 2024, ${SAO('1034115')}. Accessed 1 Oct. 2026.`,
      use: 'An independent audit of the stadium authority\'s financial statements. Gives the $430 million project budget and the $300 million limit on public money (p. 22), and $22,189,838 in admissions and parking taxes for FY2023 and $11,204,916 for FY2022 (p. 12).',
      lim: 'Checks whether money was reported correctly, and does not ask whether neighborhoods benefited. Covers FY2022–2023 only. The background notes are written by the stadium authority itself, so the numbers in them are the authority\'s own statement.' },
    { key: 'fs-audit-2026', kind: 'P', mla: `<i>Financial Statements Audit Report: Washington State Public Stadium Authority, July 1, 2023 through June 30, 2025</i>. Report no. 1039131, Office of the Washington State Auditor, 26 Feb. 2026, ${SAO('1039131')}. Accessed 3 Oct. 2026.` },
    { key: 'fg-pbr', kind: 'P', mla: `First &amp; Goal, Inc. <i>2022–2023 Public Benefits Report and Plan</i>. 16 Dec. 2022, ${A('https://stadium.org/wp-content/uploads/2023/02/FGI-2022-2023-Public-Benefits-Report-Final.pdf')}. Accessed 3 Oct. 2026.` },
    { key: 'florio', kind: 'P', mla: `Florio, Mike. "Owners Approve Sale of Seahawks to Vinod Khosla and Family." <i>ProFootballTalk</i>, NBC Sports, 26 Aug. 2026, ${A('https://www.nbcsports.com/nfl/profootballtalk/rumor-mill/news/owners-approve-sale-of-seahawks-to-vinod-khosla-and-family')}. Accessed 3 Oct. 2026.` },
    { key: 'graham', kind: 'P', mla: `Graham, J. Todd. "The Six Million Dollar Mitigation." <i>Seattle Daily Journal of Commerce</i>, 27 June 2002, ${A('https://www.djc.com/news/co/11134803.html')}. Accessed 3 Oct. 2026.` },
    { key: 'horn', kind: 'S', mla: `Horn, Brady P., et al. "Proximity and Voting for Professional Sporting Stadiums: The Pattern of Support for the Seahawk Stadium Referendum." <i>Contemporary Economic Policy</i>, vol. 33, no. 4, Oct. 2015, pp. 678–88, ${A('https://doi.org/10.1111/coep.12108', 'https://doi.org/10.1111/coep.12108')}. Accessed 15 Nov. 2026.`,
      use: 'Studies the 1997 vote directly: support was lowest among people living closest to the site and highest among people with convenient access.',
      lim: 'Measures expectations before the stadium existed. Written for economists, so only the authors\' actual findings are claimed.' },
    { key: 'joshi', kind: 'S', mla: `Joshi, Aakrit, et al. "Major League Soccer Expansion and Property Values: Do Sports Franchises Generate Amenities or Disamenities?" <i>Applied Economics</i>, vol. 52, no. 44, 2020, pp. 4881–99, ${A('https://doi.org/10.1080/00036846.2020.1751050', 'https://doi.org/10.1080/00036846.2020.1751050')}. Accessed 14 Nov. 2026.`,
      use: 'Peer-reviewed, independent of the stadium authority. Seattle condo sales 2003–2016: values dropped after the Sounders joined MLS in 2009, within a mile of the stadium.',
      lim: 'Only condo prices (family homes are left out), and the effect of one team rather than the stadium\'s construction. The size of the drop changes with the method, from about 4.6% to 15.3%.' },
    { key: 'livable', kind: 'P', mla: `<i>Livable South Downtown: Background Report</i>. City of Seattle, Department of Planning and Development, Jan. 2006, ${A('https://seattle.gov/documents/departments/opcd/vault/southdowntown/backgroundreport.pdf')}. Accessed 3 Oct. 2026.` },
    { key: 'miner-downes', kind: 'S', mla: `Miner, Kimberly A., and Thomas Downes. "Stadium Subsidies, Public Choice, and Property Values: A Test of the Homevoter Hypothesis in King County, Washington." <i>Proceedings. Annual Conference on Taxation and Minutes of the Annual Meeting of the National Tax Association</i>, vol. 109, 2016, pp. 1–41. <i>JSTOR</i>, ${A('https://www.jstor.org/stable/26816515')}. Accessed 1 Oct. 2026.`,
      use: 'Tests whether people voted based on expected home values. Finds a very small negative stadium effect on property values and gives the count: 820,364 to 783,584 (51.1%).',
      lim: 'A conference paper, possibly not reviewed like a journal article. It leaves condos out and measures home prices and voting, so it cannot speak to businesses or jobs. The page numbers I cite come from the October 2016 draft of the paper.' },
    { key: 'noll', kind: 'S', mla: 'Noll, Roger G., and Andrew Zimbalist, editors. <i>Sports, Jobs, and Taxes: The Economic Impact of Sports Teams and Stadiums</i>. Brookings Institution Press, 1997.',
      use: 'A major book of case studies (Baltimore, Chicago, Cleveland, San Francisco and others). Its argument is that teams and stadiums are not a source of local economic growth or jobs.',
      lim: 'Published the same year as the vote, so it has no Lumen Field case study and no Seattle chapter. Used for the larger argument, keeping Brookings\' perspective in mind.' },
    { key: 'nurturing', kind: 'S', mla: `"Nurturing the Community." <i>Building Design + Construction</i>, 11 Aug. 2010, ${A('https://www.bdcnetwork.com/building-team/architects/article/55144068/nurturing-the-community')}. Accessed 3 Oct. 2026.` },
    { key: 'packer', kind: 'P', mla: `Packer, Ryan. "Seattle Council Lifts Ban on Housing in Stadium District." <i>The Urbanist</i>, 20 Mar. 2025, ${A('https://www.theurbanist.org/2025/03/20/seattle-council-lifts-ban-on-housing-in-stadium-district/')}. Accessed 1 Oct. 2026.`,
      use: 'The 6–3 vote, up to 990 homes in part of the stadium district, and why the Port of Seattle and industrial groups opposed it.',
      lim: 'The Urbanist generally supports more housing, and the article was published before the board ruled on the law.' },
    { key: 'project-budget', kind: 'P', mla: `"Project Budget &amp; Financing Facts." ${PSA}, n.d., ${A('https://stadium.org/construction/project-budget-financing-facts/')}. Accessed 3 Oct. 2026.` },
    { key: 'rcw-36102', kind: 'P', mla: `"RCW 36.102.060: Public Stadium Authority—Powers and Duties." <i>Revised Code of Washington</i>, Washington State Legislature, n.d., ${RCW('36.102.060')}. Accessed 3 Oct. 2026.` },
    { key: 'rcw-43020', kind: 'P', mla: `"RCW 43.99N.020: General Obligation Bonds—Certifications by Public Stadium Authority—Obligations of Team Affiliate." <i>Revised Code of Washington</i>, Washington State Legislature, n.d., ${RCW('43.99N.020')}. Accessed 3 Oct. 2026.` },
    { key: 'rcw-43060', kind: 'P', mla: `"RCW 43.99N.060: Stadium and Exhibition Center Account—Youth Athletic Facility Account—Community Outdoor Athletic Facility Loans and Grants." <i>Revised Code of Washington</i>, Washington State Legislature, n.d., ${RCW('43.99N.060')}. Accessed 3 Oct. 2026.` },
    { key: 'schaefer', kind: 'P', mla: `Schaefer, David. "Referendum 48: From Backer to Ballots, Stadium Vote Is Unique; Returns Now Arriving in Mostly-Mail Poll on Billionaire's Plan to Keep the Seahawks." <i>The Seattle Times</i>, 8 June 1997, ${A('https://archive.seattletimes.com/archive/19970608/2543388/referendum-48-from-backer-to-ballots-stadium-vote-is-unique--returns-now-arriving-in-mostly-mail-poll-on-billionaires-plan-to-keep-the-seahawks')}. Accessed 1 Oct. 2026.`,
      use: 'What voters were told right before the vote: yes kept the team, no meant Allen would not buy it. Gives the $300 million public share, Allen\'s $100 million and his campaign spending. This is the "promises" side of the scoreboard.',
      lim: 'Written before the count, so it has plans and no results. Its cost figures are split into pieces (exhibition hall, garage, Kingdome demolition).' },
    { key: 'seattle-six', kind: 'P', mla: `"Seattle to Host Six Prestigious Matches of FIFA World Cup 26." <i>Lumen Field</i>, 4 Feb. 2024, ${A('https://www.lumenfield.com/venue-info-news/fifa-world-cup-26-tm-seattle-match-schedule-announcement')}. Accessed 3 Oct. 2026.` },
    { key: 'sres610', kind: 'P', mla: `United States, Congress, Senate. <i>Congratulating the Seattle Seahawks for Winning Super Bowl LX</i>. S. Res. 610, 119th Congress, 2nd session, Government Publishing Office, 12 Feb. 2026, ${A('https://www.govinfo.gov/content/pkg/BILLS-119sres610ats/pdf/BILLS-119sres610ats.pdf')}. Accessed 3 Oct. 2026.` },
    { key: 'voters-pamphlet', kind: 'P', mla: `<i>Voters Pamphlet: Special Election, June 17, 1997</i>. Washington State, Office of the Secretary of State, 1997, ${A('https://sos.wa.gov/sites/default/files/2022-05/Voters%27%2520Pamphlet%25201997%2520Special%2520Election.pdf')}. Accessed 3 Oct. 2026.` },
  ];

  // Figures: photographs (Wikimedia Commons, dates from each file page) and aerial imagery, as MLA entries.
  const WC = (file) => `<i>Wikimedia Commons</i>, ${A('https://commons.wikimedia.org/wiki/File:' + file)}. Accessed 3 Oct. 2026.`;
  const KC = (yr, by) => ({ key: 'img-kc-' + yr, mla: `King County GIS Center. Aerial orthoimagery of the stadium site in Seattle, ${yr}. Imagery by ${by}, ${A('https://gismaps.kingcounty.gov/')}. Accessed 4 Oct. 2026.` });
  const IMAGES = [
    { key: 'img-north', mla: `Bromage, Art. <i>Qwest Field with Seattle in the Background</i>. 20 Aug. 2009. ${WC('Qwest_Field_with_Seattle_in_the_background.jpg')} CC BY-SA 2.0.` },
    KC('1936', 'King County'), KC('1998', 'King County and Washington State Department of Natural Resources'),
    KC('2000', 'Space Imaging and Pacific Meridian Resources'), KC('2002', 'Space Imaging and Pacific Meridian Resources'), KC('2025', 'EagleView Technologies'),
    { key: 'img-cid', mla: `Mabel, Joe. <i>Seattle - Chinatown Gate 11</i>. 14 Aug. 2010. ${WC('Seattle_-_Chinatown_gate_11.jpg')} CC BY-SA 3.0.` },
    { key: 'img-pioneer', mla: `Mabel, Joe. <i>Seattle - Pioneer Square Park 02</i>. 22 Feb. 2010. ${WC('Seattle_-_Pioneer_Square_Park_02.jpg')} CC BY-SA 3.0.` },
    { key: 'img-sodo', mla: `Mabel, Joe. <i>Seattle - Sodo Rail Yard 02</i>. 14 July 2008. ${WC('Seattle_-_Sodo_rail_yard_02.jpg')} CC BY-SA 3.0.` },
    { key: 'img-wave', mla: `Mabel, Joe. <i>Seattle - The Wave 02</i>. 5 Aug. 2017. ${WC('Seattle_-_The_Wave_02.jpg')} CC BY 4.0.` },
    { key: 'img-port', mla: `Ramirez, Daniel. <i>Container Crane Qwest Field</i>. 22 Aug. 2008. ${WC('Container_Crane_Qwest_Field_(2874285806).jpg')} CC BY 2.0.` },
    { key: 'img-implosion', mla: `Seattle Municipal Archives. <i>Kingdome Implosion</i>. 26 Mar. 2000. ${WC('Kingdome_implosion.jpg')} CC BY 2.0.` },
    { key: 'img-kingdome', mla: `Seattle Municipal Archives. <i>Kingdome and Skyline, circa 1985</i>. ${WC('Kingdome_and_skyline,_circa_1985_-_Flickr_-_Seattle_Municipal_Archives.jpg')} CC BY 2.0.` },
    { key: 'img-parade', mla: `SounderBruce. <i>Seattle Seahawks Super Bowl LX Parade - 05</i>. 11 Feb. 2026. ${WC('Seattle_Seahawks_Super_Bowl_LX_parade_-_05.jpg')} CC BY-SA 4.0.` },
    { key: 'img-naip', mla: `United States, Department of Agriculture. National Agriculture Imagery Program (NAIP) orthoimagery of Seattle. <i>The National Map</i>, U.S. Geological Survey, ${A('https://apps.nationalmap.gov/')}. Accessed 4 Oct. 2026. Public domain.` },
  ];

  // ---------- render static data ----------
  const STAMP = {
    'KEPT': ['kept', 'Kept', 'approved'],
    'PARTLY KEPT': ['partly', 'Partly kept', 'approved as noted'],
    'NOT KEPT': ['not', 'Not kept', 'rejected'],
    'TECHNICALITY': ['void', 'Technicality', 'expired · void'],
  };
  const tag = (k) => (k === 'P' ? '<span class="src-tag primary">Primary</span>' : k === 'S' ? '<span class="src-tag secondary">Secondary</span>' : '');
  const KEYS = {
    pce: ['PCE', 'Theme 5, Politics and Power: votes, laws and who gets to decide. Click for the legend.'],
    wxt: ['WXT', 'Theme 2, Work, Exchange, and Technology: who paid and what the local economy got. Click for the legend.'],
    '2c': ['2.C', 'Skill 2.C: a source\'s point of view, purpose, situation and audience limit how it can be used. Click for the legend.'],
    '5b': ['5.B', 'Skill 5.B: how one development relates to another (cause and effect, continuity and change). Click for the legend.'],
  };
  const keyTag = (k) => `<span class="key-tag" data-key="${k}" title="${KEYS[k][1]}">${KEYS[k][0]}</span>`;
  function renderBoard() {
    // each row: a header button that opens the evidence, and the evidence itself (which holds citation buttons, so it sits outside the header)
    // ponytail: the rows are already in group order, so "By who it was for" only shows the three group headings;
    // if the row order ever changes, sort SCORE.rows by r.g in setGroup() before showing them.
    const tally = (g) => Object.keys(STAMP).map((v) => [v, SCORE.rows.filter((r) => r.g === g && r.verdict === v).length])
      .filter(([, n]) => n).map(([v, n]) => `${n} ${STAMP[v][1].toLowerCase()}`).join(' · ');
    $('#rows').innerHTML = SCORE.rows.map((r, i) => {
      const s = STAMP[r.verdict];
      const first = i === 0 || SCORE.rows[i - 1].g !== r.g;
      return `<div class="srow${first ? ' g-first' : ''}" role="row">
        ${first ? `<div class="rgroup"><b>${GROUPS[r.g]}</b><span>${tally(r.g)}</span></div>` : ''}
        <button type="button" class="srow-h" aria-expanded="false" aria-controls="ev-${i}">
          <span class="i">${String(i + 1).padStart(2, '0')}</span>
          <span class="p">${r.short}</span><span class="r">${r.result}</span>
          <span class="stamp ${s[0]}">${s[1]}<small>${s[2]}</small></span>
        </button>
        <div class="ev" id="ev-${i}">${(r.keys || []).map(keyTag).join('')}${r.ev}</div>
      </div>`;
    }).join('');
    const count = (v) => SCORE.rows.filter((r) => r.verdict === v).length;
    $('#tot').innerHTML = Object.keys(STAMP).filter((v) => count(v)).map((v) => `<span><b>${count(v)}</b>${STAMP[v][1]}</span>`).join('');
    $('#answer-text').innerHTML = ANSWER;
    $('#bottomline').innerHTML = SCORE.bottom;
    $$('.srow-h').forEach((b) => b.addEventListener('click', () => {
      const open = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(open));
      b.parentNode.classList.toggle('open', open);
      if (!open) return;
      // the presenter keys cannot scroll a sheet body, so the opened evidence is brought into view (offsets are from the sheet)
      const body = b.closest('.body'), ev = b.nextElementSibling;
      const want = Math.min(b.offsetTop - 8, ev.offsetTop + ev.offsetHeight + 12 - body.clientHeight);
      if (want > body.scrollTop) body.scrollTop = want;
    }));
  }
  // MLA order: alphabetical by the first element, ignoring quotation marks, markup and a leading A / An / The
  const sortKey = (s) => s.mla.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/^["“]/, '').replace(/^(a|an|the)\s+/i, '').toLowerCase();
  const byMLA = (a, b) => sortKey(a).localeCompare(sortKey(b), 'en', { numeric: true });
  function renderSources() {
    const entry = (s) => `<div class="src" id="ref-${s.key}" tabindex="-1"><p class="mla">${tag(s.kind)}${s.mla}</p>` +
      (s.use ? `<details><summary>Why this source · limits</summary><p><b>Useful:</b> ${s.use}</p><p><b>Limits:</b> ${s.lim}</p></details>` : '') +
      '<p class="cited-on"></p></div>';
    $('#sources-body').innerHTML =
      '<h3>Works cited</h3>' +
      '<p class="note">Two lists in MLA 9 order: sources, then figures. Every citation on the sheets opens its entry here. <span class="src-tag primary">Primary</span> means made at the time by the people or agencies involved (laws, ballots, audits, official pages, news of the day). <span class="src-tag secondary">Secondary</span> means later analysis by historians and economists. The sources from my proposal have a "Why this source · limits" note.</p>' +
      SOURCES.slice().sort(byMLA).map(entry).join('') +
      '<h3>Figures: photographs and aerial imagery</h3>' +
      '<p class="note">Every photo is a real photograph from Wikimedia Commons, and the aerial views are government orthoimagery. They all count as primary sources.</p>' +
      IMAGES.slice().sort(byMLA).map(entry).join('') +
      '<h3>Built with</h3><p class="note">3D stadium, plan, ballot and charts drawn in code with three.js and GSAP. Street positions from OpenStreetMap (© OpenStreetMap contributors). Not affiliated with the Seattle Seahawks or Lumen Field.</p>';
  }
  // "Cited on: A-101, R-001" under each entry: the sheets whose text cites it (buttons close the drawer and go there)
  function renderCitedOn() {
    const where = {};
    $$('.cite[data-ref]').forEach((b) => {
      if (b.closest('#pressbox, .symkey')) return;
      const sec = b.closest('#story > section');
      const id = sec ? sec.id : 'top'; // the footer note counts with the cover
      (where[b.dataset.ref] = where[b.dataset.ref] || new Set()).add(id);
    });
    $$('#sources-body .src').forEach((el) => {
      const ids = Array.from(where[el.id.slice(4)] || []);
      const line = el.querySelector('.cited-on');
      line.innerHTML = ids.length ? 'Cited on: ' + ids.map((id) => `<button type="button" class="sheet-link" data-go="${id}">${document.getElementById(id).dataset.sheet}</button>`).join(', ') : '';
    });
  }
  renderBoard();
  renderSources();

  // ---------- drafting marks: revision clouds + plotted sheet frames ----------
  function cloudPath(w, h, r) {
    // scalloped outline around a w x h box: arcs of radius r along each side
    const pts = [];
    const side = (x0, y0, x1, y1) => {
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / (r * 1.6)));
      for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * (i + 1)) / n, y0 + ((y1 - y0) * (i + 1)) / n]);
    };
    side(0, 0, w, 0); side(w, 0, w, h); side(w, h, 0, h); side(0, h, 0, 0);
    return 'M0 0 ' + pts.map(([x, y]) => `A${r} ${r} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  }
  function drawClouds() {
    $$('.revcloud').forEach((el) => {
      el.querySelector('svg.cloud')?.remove();
      const w = el.offsetWidth + 20, h = el.offsetHeight + 20;
      if (!w || !h) return;
      el.insertAdjacentHTML('beforeend', `<svg class="cloud" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${cloudPath(w, h, 9)}"/></svg>`);
    });
  }
  $$('.sheet').forEach((s) => s.insertAdjacentHTML('afterbegin', '<svg class="frame" aria-hidden="true"><rect pathLength="1000"/></svg>'));

  // ---------- chapters ----------
  const chapters = $$('#story > section');
  const ids = chapters.map((c) => c.id);
  const labels = { top: 'Cover', kickoff: 'General notes', legend: 'Legend', 'panel-1': '1 · The vote', 'panel-2': '2 · The build', 'panel-3': '3 · The money', 'panel-4': '4 · The neighbors', 'panel-5': '5 · The housing', final: 'Final score', questions: 'Questions' };
  const narrow = () => window.innerWidth <= 820;
  let current = '';
  // Hooks for js/fx.js and js/sound.js (the motion + sound layer): window.LF plus 'lf:*' events on document.
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
  window.LF = {
    reduced, shot: !!shot, narrow, scrollTo: null, // fx.js may set scrollTo(y, instant, seconds, 'out') when it runs a smooth-scroll engine
    go: (id, instant) => go(id, instant), step: (dir) => step(dir), openSources: (on) => openSources(on),
    holdY: (id) => holdY(document.getElementById(id)), storyT: () => storyT(),
    // stage mode (below): vis(id) = how much of that sheet is on the table, 0 cleared to 1 in place (always 1 outside stage mode)
    vis: (id) => { const i = ids.indexOf(id); return i < 1 ? 1 : nav && id !== nav.from && id !== nav.to ? 0 : visOf(i, window.scrollY); }, // 0 for sheets a jump flies over
    get stage() { return stage; },
    get ids() { return ids; }, get scene() { return scene; }, get current() { return current; },
  };
  const holdY = (sec) => (sec.id === 'top' ? 0 : narrow() ? sec.offsetTop + innerHeight * 0.7 - 66 : sec.offsetTop + innerHeight * 0.62);
  const c01 = (x) => Math.min(1, Math.max(0, x));

  // story time t for the 3D scene. In stage mode the camera flies while the table is clear between two sheets;
  // in the normal flow (phones, reduced motion) it flies during a chapter's first ~0.8 screens. Then it holds.
  function storyT() {
    const y = window.scrollY, vh = window.innerHeight;
    let t = 0;
    for (let i = 1; i < chapters.length; i++) {
      // the first flight (cover to kickoff) always waits for the satellite photo to hand over to the model
      const far = stage && i > 1, s = chapters[i], start = s.offsetTop - vh * (far ? 1.03 : 0.3);
      if (y < start) break;
      const p = Math.min(1, (y - start) / (vh * (far ? 1.2 : 0.8)));
      const a = +chapters[i - 1].dataset.t, b = +s.dataset.t;
      t = a + (b - a) * (p * p * (3 - 2 * p));
    }
    return t;
  }

  // ---------- stage mode (desktop): sheets are fixed to the screen and the scroll position slides them on and off ----------
  // Leaving a sheet, its plates slide off to the right and the sheet slides off to the left. The table is clear while the
  // camera flies, and a title card names the sheet that is coming. Then that sheet slides in and is plotted (js/fx.js).
  // Phones, reduced motion and ?shot keep the normal sticky flow.
  const root = document.documentElement, slug = $('#slug'), foot = $('.endnote');
  const EDGE = 0.04, SLIDE = 0.56, REACH = EDGE + SLIDE; // screens of scroll: still zone at a hold point, length of a slide
  const SAT_Y = 1.7;                                     // screens of scroll the satellite zoom takes (heroUpdate)
  const parts = chapters.map((sec) => {
    const block = $('.rfiblock', sec);
    return {
      sec, pin: $('.pin', sec), main: $('.sheet', sec) || block, plates: $$('.plates > *', sec), last: -1,
      rise: sec.classList.contains('review'), // the wide centered sheet comes up from below instead of in from the left
      title: ($('h2', sec) || {}).textContent || '', meta: $$('.eyebrow span', sec).map((n) => n.textContent).join(' · '),
    };
  });
  let stage = false, nav = null, lastY = window.scrollY, dir = 1, slugKey = '', keepId = '', touching = false;
  const outCubic = (x) => 1 - Math.pow(1 - x, 3);
  const stageWanted = () => !reduced && !shot && !narrow();
  function setStage(on) {
    if (on === stage) return;
    stage = on; nav = null;
    root.classList.toggle('stage-mode', on);
    parts.forEach((c) => {
      c.last = -1;
      c.pin.classList.remove('is-live', 'is-moving');
      c.pin.style.transform = '';
      [c.main].concat(c.plates).forEach((n) => { if (n) { n.style.transform = ''; n.style.opacity = ''; } });
    });
    slug.style.opacity = '';
    lastT = -1; // the camera windows differ between the two modes
  }
  function visOf(i, y) {
    if (!stage) return 1;
    const d = (y - holdY(chapters[i])) / innerHeight;
    if (d <= 0) return c01((d + REACH) / SLIDE);
    return i === chapters.length - 1 ? 1 : 1 - c01((d - EDGE) / SLIDE);
  }
  function stageUpdate() {
    const want = stageWanted();
    if (want !== stage) setStage(want);
    if (!stage) return;
    const y = window.scrollY;
    if (Math.abs(y - lastY) > 0.5) { dir = y > lastY ? 1 : -1; lastY = y; }
    if (nav) { // a jump lasts until it arrives or stops moving (snap)
      if (Math.abs(y - nav.y) < 2) { nav = null; wheelLock = performance.now() + 350; } else nav.seen = performance.now();
    }
    for (let i = 1; i < parts.length; i++) {
      const c = parts[i];
      let v = visOf(i, y);
      if (nav && c.sec.id !== nav.from && c.sec.id !== nav.to) v = 0; // a jump over several sheets does not flash the ones in between
      if (Math.abs(v - c.last) < 0.0004) continue;
      c.last = v;
      c.pin.classList.toggle('is-live', v > 0);
      c.pin.classList.toggle('is-moving', v > 0 && v < 0.98);
      if (v <= 0) continue;
      // the sheet leads on the way in and leaves last; each plate follows a beat behind it
      const S = 0.22, k = 1 + S * c.plates.length, done = v >= 1;
      const e0 = outCubic(c01(v * k));
      if (c.main) {
        c.main.style.opacity = done ? '' : Math.min(1, e0 * 2.5).toFixed(3);
        c.main.style.transform = done ? '' : c.rise ? `translate3d(0, ${((1 - e0) * 10).toFixed(3)}vh, 0)`
          : `translate3d(calc(${(e0 - 1).toFixed(4)} * (100% + 12vw)), 0, 0) rotate(${((e0 - 1) * 1.5).toFixed(3)}deg)`;
      }
      c.plates.forEach((p, j) => {
        const e = outCubic(c01(v * k - S * (j + 1)));
        p.style.opacity = done ? '' : Math.min(1, e * 2.5).toFixed(3);
        p.style.transform = done ? '' : `translate3d(calc(${(1 - e).toFixed(4)} * (100% + 16vw)), 0, 0)`;
      });
    }
    // the footer pushes the last sheet up as it comes in, so it never covers the sheet's buttons
    const push = foot ? Math.max(0, innerHeight - foot.getBoundingClientRect().top) : 0;
    parts[parts.length - 1].pin.style.transform = push > 0.5 ? `translateY(${-push.toFixed(1)}px)` : '';
    slugUpdate(y);
  }
  // the title card: up while nothing is on the table, naming the sheet that is coming
  function slugUpdate(y) {
    const vh = innerHeight, R = REACH * vh, n = chapters.length;
    let a = 0, k = -1;
    if (nav && nav.from !== nav.to) {
      const s = nav.y >= nav.y0 ? 1 : -1, i0 = ids.indexOf(nav.from);
      const leave = i0 > 0 ? holdY(chapters[i0]) + s * R : vh * SAT_Y;
      a = c01((Math.min(s * (y - leave), s * (nav.y - s * R - y)) / vh + (i0 > 0 ? 0.12 : 0)) / 0.3); // no head start over the cover's field
      k = ids.indexOf(nav.to);
    } else {
      let i = 0;
      for (let j = 1; j < n; j++) if (holdY(chapters[j]) <= y) i = j;
      if (i < n - 1) {
        const leave = i ? holdY(chapters[i]) + R : vh * SAT_Y;
        a = c01((Math.min(y - leave, holdY(chapters[i + 1]) - R - y) / vh + (i ? 0.12 : 0)) / 0.3);
        k = dir > 0 ? i + 1 : i;
      }
    }
    if (k < 1) a = 0; // nothing is announced on the way back up to the cover
    if (a > 0 && slugKey !== ids[k]) {
      slugKey = ids[k];
      $('#slug-no').textContent = chapters[k].dataset.sheet || '';
      $('#slug-meta').textContent = parts[k].meta;
      $('#slug-t').textContent = parts[k].title;
    }
    slug.style.opacity = a.toFixed(3);
    slug.style.setProperty('--a', outCubic(a).toFixed(3));
  }
  // After a scrollbar drag, a touch scroll or a resize the page can stop between two sheets: glide on to the nearer
  // one in the direction of travel, so a sheet is never left half on the table.
  let snapT = 0;
  function scheduleSnap() { clearTimeout(snapT); if (stage) snapT = setTimeout(snap, 180); }
  // back from the first sheet to the end of the satellite zoom: the field seen from above
  function toField() {
    const y1 = innerHeight * SAT_Y, y0 = window.scrollY, dur = glideDur(Math.abs(y1 - y0));
    nav = { from: current, to: 'top', y0, y: y1, seen: performance.now() };
    glide(y1, false, dur);
    scheduleSnap();
  }
  function snap() {
    if (!stage || touching) return;
    if (drawer.classList.contains('open') || !keys.hidden || root.classList.contains('fx-pen')) { scheduleSnap(); return; } // look again once it is closed
    if (nav) { // a glide is still running: look again later. One that has not moved for a while was cut short: pick it up again
      if (performance.now() - nav.seen > 1200) {
        const to = nav.to, y1 = nav.y;
        nav = null;
        if (Math.abs(window.scrollY - y1) > 2) { if (to === 'top' && y1 > 0) toField(); else go(to); return; }
        queue();
      }
      scheduleSnap();
      return;
    }
    const y = window.scrollY, vh = innerHeight, n = chapters.length;
    let i = 0;
    for (let j = 1; j < n; j++) if (holdY(chapters[j]) <= y + 1) i = j;
    const a = i ? holdY(chapters[i]) : 0, b = i < n - 1 ? holdY(chapters[i + 1]) : 0;
    if (i === 0) {
      if (y <= vh * SAT_Y + 2) return;                        // inside the satellite zoom: free scrolling
      if (dir > 0) go(ids[1]); else toField();                 // past it: on to the first sheet, or back to the end of the zoom
    } else if (i < n - 1 && y - a > 2) {                       // below the last sheet is the footer: free
      go(ids[dir > 0 ? (y - a > vh * 0.2 ? i + 1 : i) : (b - y > vh * 0.2 ? i : i + 1)]);
    }
  }
  // The mouse wheel turns one sheet at a time in stage mode (the satellite zoom above and the footer below scroll freely).
  let wheelAcc = 0, wheelT = 0, wheelLock = 0, insideT = 0;
  let zt = 0, ztT = 0, zEndT = 0; // inside the satellite zoom: where the smooth-scroll engine is heading (estimate), last wheel, last clamp
  function canScrollInside(t, dy) {
    for (let n = t; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      if (!n.matches('.sheet .body, .specbook .body')) continue;
      if (n.scrollHeight > n.clientHeight + 8 && (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0)) return true;
    }
    return false;
  }
  window.addEventListener('wheel', (e) => {
    if (!stage || e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (drawer.classList.contains('open') || !keys.hidden || root.classList.contains('fx-pen')) return;
    const y = window.scrollY, vh = innerHeight, down = e.deltaY > 0, lim = vh * SAT_Y, now = performance.now();
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
    const lastHold = holdY(chapters[chapters.length - 1]);
    if (canScrollInside(e.target, dy)) { insideT = now; return; }
    if (now - insideT < 450) { insideT = now; e.preventDefault(); e.stopPropagation(); return; } // the same gesture that scrolled a sheet's text does not turn the sheet
    if (down && y < lim - 2) {
      // The satellite zoom scrolls freely, but one hard flick must not carry on past the first sheet: wheel input that
      // would push the smooth scroll beyond the end of the zoom is swallowed and the page settles on the end of the zoom.
      zt = (now - ztT > 1300 ? y : Math.max(zt, y)) + dy; ztT = now;
      if (zt <= lim) return;
      e.preventDefault(); e.stopPropagation();
      if (now - zEndT > 1000) { zEndT = now; glide(lim, false, 0.9, 'out'); }
      wheelLock = now + 500;
      return;
    }
    ztT = 0;
    if (down ? y >= lastHold - 2 : y <= lim + 2) return;       // free: the footer below the last sheet, the zoom on the way up
    e.preventDefault(); e.stopPropagation();                   // also keeps the smooth-scroll engine out of it
    if (nav || now < wheelLock) { wheelAcc = 0; wheelT = now; return; } // one turn at a time
    if (now - wheelT > 220) wheelAcc = 0;
    wheelT = now;
    wheelAcc += dy;
    if (Math.abs(wheelAcc) < 50) return;
    wheelAcc = 0; wheelLock = now + 700;
    if (!down && y <= holdY(chapters[1]) + 4) toField();
    else step(down ? 1 : -1);
  }, { capture: true, passive: false });
  window.addEventListener('touchstart', () => { touching = true; nav = null; }, { passive: true });
  ['touchend', 'touchcancel'].forEach((t) => window.addEventListener(t, () => { touching = false; scheduleSnap(); }, { passive: true }));

  function setActive(id) {
    if (id === current) return;
    if (current === 'panel-2') leaveSlider();
    current = id;
    $$('.index a').forEach((a) => a.classList.toggle('is-active', a.dataset.ch === id));
    const sec = document.getElementById(id);
    $('#hud-sheet').textContent = (sec && sec.dataset.sheet) || 'G-000';
    enterChapter(id);
    timerStart(id);
    emit('lf:chapter', { id, sheet: (sec && sec.dataset.sheet) || 'G-000' });
  }

  // ---------- details ----------
  const fmt = (n) => n.toLocaleString('en-US');
  function countUp(el, to, prefix = '', dur = 1.4) {
    if (reduced || shot || !window.gsap) { el.textContent = prefix + fmt(to); return; }
    const o = { v: 0 };
    gsap.to(o, { v: to, duration: dur, ease: 'expo.out', onUpdate: () => (el.textContent = prefix + fmt(Math.round(o.v))) });
  }
  const sfx = (name) => { try { window.LFSound && window.LFSound.play(name); } catch (err) { /* sound is optional */ } };
  // two-state control (.seg): the pressed button names the state
  function seg(root, on) {
    const bs = $$('.tool', root);
    bs.forEach((b) => b.addEventListener('click', (e) => {
      bs.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      on(b.value);
      if (e.detail) b.blur(); // after a mouse click, Space goes back to "next sheet"
    }));
  }
  const done = new Set();
  let moneyWait = false;
  function enterChapter(id) {
    const sec = document.getElementById(id);
    if (!sec) return;
    if (!reduced && !shot && sec.querySelector('.sheet')) {
      const pin = sec.querySelector('.pin');
      pin.classList.remove('plotting'); void pin.offsetWidth; pin.classList.add('plotting');
      clearTimeout(pin._t); pin._t = setTimeout(() => pin.classList.remove('plotting'), 1500);
      clearTimeout(pin._d); pin._d = setTimeout(() => $$('.plate, .hoodcard', sec).forEach((p) => p.classList.add('dev')), 1700);
    }
    if ((reduced || shot) && sec) $$('.plate, .hoodcard', sec).forEach((p) => p.classList.add('dev'));
    if (id === 'panel-2') playYears(); // replays if the first run was cut short
    if (done.has(id)) return;
    done.add(id);
    if (id === 'panel-3') {
      // in stage mode the count waits until the sheet is on the table (and does not run for a sheet a jump flies over)
      const el = $('#money-count'), wait = stage && !!window.gsap;
      if (wait) el.textContent = '$0';
      if (!moneyWait) {
        moneyWait = true;
        (function play() {
          if (wait && stage && window.LF.vis(id) < 0.98) return requestAnimationFrame(play);
          moneyWait = false;
          countUp(el, 22189838, '$', 1.8);
          $('.years', sec).classList.remove('pre');
        })();
      }
    }
    requestAnimationFrame(drawClouds);
  }
  if (shot || reduced) $('.years').classList.remove('pre');

  // A-101 ballot: the viewer votes first, then the real count draws. Under reduced motion or ?shot the count is simply shown.
  const ballot = $('#ballot'), voteLine = $('#vote-line');
  const VOTE = { yes: ['Approved', 'won'], no: ['Rejected', 'lost'] };
  if (!reduced && !shot) ballot.classList.add('pre', 'zero');
  function revealVote(e) {
    if (!ballot.classList.contains('pre')) return;
    const a = document.activeElement; // the cover is about to go: a mouse click drops focus, the keyboard moves on to the first oval
    if (a && a.id === 'vote-reveal') { if (e && e.detail) a.blur(); else $('.opt', ballot).focus(); }
    ballot.classList.remove('pre', 'zero'); // the bars grow from 0 to 51.1% and 48.9% (CSS transition)
    ballot.classList.add('opened');         // the cover slides off, then is taken away
    setTimeout(() => ballot.classList.remove('opened'), 700);
    $$('.count', ballot).forEach((n) => countUp(n, +n.dataset.to));
    sfx('paper');
  }
  function castVote(v) {
    $$('.opt', ballot).forEach((b) => b.setAttribute('aria-pressed', String(b.value === v)));
    voteLine.innerHTML = `You voted ${VOTE[v][0]}, and that side ${VOTE[v][1]} by 36,780 votes ${c('miner-downes', '30')}.`;
    glueCites(voteLine);
    sfx('stamp');
    revealVote();
  }
  $$('.opt', ballot).forEach((b) => b.addEventListener('click', (e) => { castVote(b.value); if (e.detail) b.blur(); }));
  $('#vote-reveal').addEventListener('click', revealVote);

  // A-103 riser: pick which years flow
  seg($('#riser .seg'), (era) => { $('#riser').dataset.era = era; });

  // R-001: list the promises in order, or under who each one was for (the headings sit inside each group's first row)
  seg($('#rview'), (v) => {
    const on = v === 'who', F = window.Flip;
    let state = null;
    if (!reduced && !shot && window.gsap && F) { try { gsap.registerPlugin(F); state = F.getState('#rows .srow-h, #rows .srow.open .ev'); } catch (err) { state = null; } }
    $('#rows').classList.toggle('grouped', on);
    $('#rview-note').hidden = !on;
    if (!state) return;
    try {
      F.from(state, { duration: 0.7, ease: 'expo.out' });
      if (on) gsap.from('#rows .rgroup, #rview-note', { opacity: 0, duration: 0.5, delay: 0.15, ease: 'expo.out', clearProps: 'opacity' });
    } catch (err) { /* rows are already in place */ }
    sfx('paper');
  });

  // photo plates: cyanotype prints develop on hover/focus; tap toggles on touch
  $$('.plate .print').forEach((p) => {
    p.setAttribute('role', 'button');
    p.setAttribute('aria-label', 'Develop this print into full color');
    const flip = () => p.closest('.plate, .hoodcard').classList.toggle('dev');
    p.addEventListener('click', flip);
    p.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); flip(); } });
  });
  // aerial time slider: the same block of SODO from above, 1936 → 2025
  const ts = $('#timeslider'), tsRange = $('#ts-range'), tsFrames = $$('#timeslider img'), tsStops = $$('#timeslider .stop');
  const TS = [['1936', `Rail yards and open ground, with no Kingdome and no stadium yet ${c('img-kc-1936')}.`], ['1998', `The Kingdome and its parking lots, the year after the vote ${c('img-kc-1998')}.`], ['2000', `The Kingdome is gone and the site is torn up for construction ${c('img-kc-2000')}.`], ['2002', `The new stadium stands where the Kingdome was ${c('img-kc-2002')}.`], ['2025', `Lumen Field in 2025, with new buildings on the lot north of the stadium ${c('img-kc-2025')}.`]];
  // The 3D model follows the slider through scene.setSiteYear (js/stadium.js). Without WebGL the photos still work.
  const ts3dBtn = $('#ts-3d'), ts3dState = $('#ts-3d-state');
  let ts3d = true, siteT = 0, autoT = [];
  function label3D(msg) {
    const ok = !!(scene && typeof scene.setSiteYear === 'function');
    const none = !ok && (!!scene || document.body.classList.contains('no-webgl'));
    ts3dBtn.disabled = none;
    ts3dBtn.setAttribute('aria-pressed', String(ts3d && !none));
    ts3dState.textContent = none ? 'No 3D on this screen, photos only' : !ts3d ? 'Off, photos only' : msg || '3D model follows the slider';
  }
  // year = one of the slider years, or null to put today's stadium back; hold = ms until it goes back by itself
  // Going forward one year at a time, the model plays the stage in between: the yards are cleared and the Kingdome is
  // built, it comes down and the site is cleared, the new stadium goes up (js/stadium.js; siteDur gives each length).
  const STAGE = { 1936: 'going back to 1936', 1998: 'building the Kingdome', 2000: 'the Kingdome comes down', 2002: 'building the new stadium', 2025: 'building the new stadium' };
  let site3dYear = null, siteAnimMs = 0, buildLblT = 0;
  function site3D(year, hold, msg) {
    clearTimeout(siteT); clearTimeout(buildLblT);
    const y = ts3d ? year : null, has3d = !!(scene && typeof scene.setSiteYear === 'function');
    siteAnimMs = 0;
    if (has3d) {
      try {
        if (y && typeof scene.siteDur === 'function') siteAnimMs = scene.siteDur(site3dYear, y) * 1000;
        scene.setSiteYear(y);
      } catch (err) { siteAnimMs = 0; /* photos still work */ }
    }
    site3dYear = y;
    label3D(siteAnimMs ? '3D model: ' + STAGE[y] : y ? '3D model is showing ' + y : msg);
    if (siteAnimMs) buildLblT = setTimeout(() => label3D('3D model is showing ' + y), siteAnimMs);
    if (y && hold) siteT = setTimeout(() => site3D(null, 0, '3D model is back to today'), hold + siteAnimMs);
  }
  let autoRun = 0;
  function stopAuto() { autoRun++; autoT.forEach(clearTimeout); autoT = []; }
  function leaveSlider() { stopAuto(); site3D(null); }
  ts3dBtn.addEventListener('click', (e) => {
    ts3d = !ts3d; tsPlayed = true; stopAuto();
    site3D(ts3d ? +TS[+tsRange.value][0] : null, 6000);
    if (e.detail) ts3dBtn.blur();
  });
  // src: 'user' (slider or a year button) or 'auto' (the first-visit run); the call at load has none and leaves the model alone
  function setYear(i, src) {
    i = Math.max(0, Math.min(4, +i));
    tsRange.value = i;
    tsFrames.forEach((im, k) => im.classList.toggle('on', k === i));
    tsStops.forEach((s, k) => s.setAttribute('aria-pressed', String(k === i)));
    $('#ts-year').textContent = TS[i][0];
    $('#ts-note').innerHTML = TS[i][1]; glueCites($('#ts-note'));
    tsRange.setAttribute('aria-valuetext', TS[i][0]);
    if (!src) return;
    if (src === 'user') { stopAuto(); tsPlayed = true; }
    if (current === 'panel-2') site3D(+TS[i][0], src === 'user' ? 6000 : 0);
  }
  tsRange.addEventListener('input', () => setYear(tsRange.value, 'user'));
  tsRange.addEventListener('pointerup', () => tsRange.blur()); // after a drag, the arrows go back to changing sheets
  tsStops.forEach((s, k) => s.addEventListener('click', () => setYear(k, 'user')));
  let tsPlayed = false;
  setYear(0);
  function playYears() {
    // first visit to A-102: step through the years once, slowly enough to watch the Kingdome come down (1998 to 2000)
    // and the stadium go up (2000 to 2002) in the 3D model. It waits so the camera has arrived and the sheet is in place.
    // It plays on every visit, once the sheet is on the table.
    if (reduced || shot) return;
    stopAuto(); tsPlayed = false; setYear(0);
    const run = autoRun;
    (function wait() {
      if (run !== autoRun || tsPlayed) return;
      if (stage && window.LF.vis('panel-2') < 0.98) { requestAnimationFrame(wait); return; }
      // each year waits until the model has finished the stage that leads to it, then rests a moment
      const HOLD = [900, 1200, 900, 1200, 1500];
      const next = (k) => {
        if (run !== autoRun) return;
        siteAnimMs = 0;
        setYear(k, 'auto');
        const rest = siteAnimMs + HOLD[k];
        if (k === 4) { autoT = []; tsPlayed = true; siteT = setTimeout(() => site3D(null, 0, '3D model is back to today'), rest); }
        else autoT = [setTimeout(() => next(k + 1), rest)];
      };
      autoT = [setTimeout(() => next(0), stage ? 900 : 2400)];
    })();
  }

  // map neighborhoods
  function showHood(key) {
    const h = HOODS[key]; if (!h) return;
    const img = $('#hood-img');
    img.src = h[0]; img.alt = h[1];
    $('#hood-note').innerHTML = h[2];
    $('#hood-credit').innerHTML = h[3] + ' ' + c(h[4]); glueCites($('.hoodcard'));
    $$('.mapfig .hood').forEach((g) => g.classList.toggle('on', g.dataset.hood === key));
  }
  $$('.mapfig .hood').forEach((g) => {
    const show = () => showHood(g.dataset.hood);
    g.addEventListener('click', show); g.addEventListener('mouseenter', show); g.addEventListener('focus', show);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } });
  });

  showHood('pioneer');

  // ---------- satellite: orbit → district → stadium → field → cyanotype → 3D plan ----------
  const sat = $('#sat'), tone = $('#sat .tone');
  const imgs = $$('#sat img'); // city (USGS NAIP), district, stadium, field (King County 2025), all centered on the field
  const reticle = $('#reticle'), scalebar = $('#scalebar'), coverBlock = $('.coverblock'), satCredit = $('#sat-credit');
  const HW = [4200, 1150, 360, 150]; // ground half-widths (m) of the four images
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const SAT_END = 1.05; // final zoom of the field image at the handoff
  const coverS = () => Math.max(innerWidth / 2400, innerHeight / 1500); // object-fit: cover scale of a 2400x1500 image
  function coverMetersPerPx() { return { mpp: (2 * HW[3] / 2400) / coverS() }; }
  const CREDIT_CITY = `Satellite: USDA NAIP orthoimagery via USGS The National Map · public domain ${c('img-naip')}`;
  const CREDIT_KC = `Aerial: King County 2025 orthoimagery by EagleView Technologies · 3-inch pixels ${c('img-kc-2025')}`;
  function heroUpdate() {
    const p = clamp01(window.scrollY / (innerHeight * 1.7));
    // four zoom stages; each image hands off to the next at matching ground scale
    const st = [clamp01(p / 0.27), clamp01((p - 0.25) / 0.25), clamp01((p - 0.48) / 0.24), clamp01((p - 0.7) / 0.3)];
    const e = (x) => 1 - Math.pow(1 - x, 2);
    const z = [0, 1, 2].map((i) => 1 + e(st[i]) * (HW[i] / HW[i + 1] - 1)).concat(1 + e(st[3]) * (SAT_END - 1));
    const d = st[3];
    const lift = narrow() ? 22 * (1 - d) : 0; // vh: on phones the stadium rides high above the title block, then settles to center for the 3D handoff
    const up = lift ? `translateY(${-lift}vh) ` : '';
    imgs.forEach((im, i) => {
      im.style.transform = `${up}scale(${z[i]})`;
      if (i) im.style.opacity = String(clamp01((st[i - 1] - 0.85) / 0.15));
    });
    reticle.style.top = `calc(50% - ${lift}vh)`;
    // the photograph turns into the cyanotype drawing, then gives way to the 3D plan
    const cy = clamp01((d - 0.2) / 0.5);
    imgs[3].style.filter = `grayscale(${cy}) contrast(${1 + cy * 0.2}) brightness(${1 + cy * 0.1})`;
    tone.style.opacity = String(cy * 0.82);
    const out = clamp01((d - 0.72) / 0.28);
    sat.style.opacity = String(1 - out);
    sat.style.visibility = out >= 1 ? 'hidden' : 'visible';
    coverBlock.style.opacity = String(1 - clamp01((p - 0.08) / 0.2));
    coverBlock.style.transform = `translateY(${clamp01((p - 0.08) / 0.2) * 30}px)`;
    satCredit.style.opacity = String(1 - out);
    satCredit.style.visibility = out >= 1 ? 'hidden' : 'visible'; // fixed on phones: gone means not tappable either
    const stage = st[2] > 0 ? (st[3] > 0 ? 3 : 2) : st[1] > 0 ? 1 : st[0] > 0.85 ? 1 : 0;
    const ck = stage === 0 ? 'city' : 'kc';
    if (satCredit.dataset.k !== ck) { satCredit.dataset.k = ck; satCredit.innerHTML = ck === 'city' ? CREDIT_CITY : CREDIT_KC; glueCites(satCredit); }
    // reticle + scale bar follow the zoom; the ring tracks the stadium's real footprint (≈250 m across)
    const groundPerScreenPx = (2 * HW[stage] / 2400) / z[stage] / coverS();
    const ringPx = Math.min(innerWidth * 0.8, Math.max(24, 250 / groundPerScreenPx));
    const retW = Math.max(ringPx * 1.6, 140);
    reticle.style.width = retW + 'px';
    // the coordinate labels sit right of the ring: hide them once they would run under the index rail or off the screen
    reticle.classList.toggle('wide', retW * 0.35 + 90 > innerWidth / 2 - (narrow() ? 4 : 96));
    reticle.firstElementChild.style.setProperty('--u', (200 / retW).toFixed(3));
    reticle.style.opacity = String(1 - out);
    const barM = 160 * groundPerScreenPx;
    const nice = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].reduce((best, n) => (Math.abs(n - barM) < Math.abs(best - barM) ? n : best), 10);
    scalebar.querySelector('.ticks').style.width = Math.round((nice / groundPerScreenPx)) + 'px';
    $('#scale-l').textContent = nice >= 1000 ? `0 —— ${nice / 1000} KM` : `0 —— ${nice} M`;
    // on phones the scale bar waits until the title block has cleared out of its way
    scalebar.style.opacity = String((narrow() ? clamp01((p - 0.2) / 0.1) : 1) * (1 - clamp01((window.scrollY - (chapters[1].offsetTop + innerHeight * 0.3)) / innerHeight)));
  }

  // ---------- 3D ----------
  const canvas = $('#stage');
  let scene = null;
  function webglOK() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (err) { return false; }
  }
  function syncTopDown() {
    // at the handoff the 3D plan must show exactly the ground the satellite image shows
    if (!scene || !scene.setTopDownHalfHeight) return;
    const { mpp } = coverMetersPerPx();
    scene.setTopDownHalfHeight((innerHeight / 2) * mpp / SAT_END);
  }
  function boot3D() {
    if (!window.StadiumScene || !webglOK()) { document.body.classList.add('no-webgl'); label3D(); return; }
    const low = narrow() || (navigator.hardwareConcurrency || 8) <= 4;
    window.StadiumScene.create(canvas, { reducedMotion: reduced, quality: low ? 'low' : 'high', city: window.CITY_DATA || null, debug: !!shot })
      .then((api) => {
        scene = api;
        label3D();
        syncTopDown();
        api.setScoreboard && api.setScoreboard(SCORE.rows.map((r) => ({ short: r.short, result: r.result, verdict: r.verdict })), plain(SCORE.bottom));
        api.onPick && api.onPick((kind, k) => {
          if (kind === 'panel') go('panel-' + k);
          else if (kind === 'scoreboard') go('final');
          else if (kind === 'pressbox') openSources(true);
        });
        lastT = -1; tick();
        emit('lf:scene', { api });
        if (shot) setTimeout(() => (document.title = 'ready'), 2500);
      })
      .catch((err) => { console.error(err); document.body.classList.add('no-webgl'); label3D(); });
  }
  if (window.THREE) boot3D(); else window.addEventListener('three-ready', boot3D, { once: true });
  setTimeout(() => { if (!scene && !window.THREE) { document.body.classList.add('no-webgl'); label3D(); } }, 10000);

  let lastT = -1;
  function tick() {
    if (!scene) return;
    const t = storyT();
    if (Math.abs(t - lastT) > 1e-4) { scene.setStory(t); lastT = t; }
  }

  // ---------- scroll loop ----------
  const finalSec = $('#final'), board = $('#board');
  let queued = false;
  function onScroll() {
    queued = false;
    heroUpdate();
    stageUpdate();
    if (keepId) { // after a resize: land on the sheet the viewer was on (the layout, and so every hold point, has moved)
      const id = keepId; keepId = '';
      if (stage && id && id !== 'top') { go(id, true); window.scrollTo(0, holdY(document.getElementById(id))); }
    }
    tick();
    // normal flow only: let the 3D review board read while the camera flies to it, then bring up the readable sheet
    // (in stage mode stageUpdate owns the sheet's opacity)
    if (!stage) {
      const q = (window.scrollY - (finalSec.offsetTop - innerHeight * 0.3)) / (innerHeight * 0.8);
      board.style.opacity = narrow() || reduced ? '1' : String(clamp01((q - 0.7) / 0.3));
    }
    const mid = window.scrollY + innerHeight * 0.5;
    let id = 'top';
    for (const s of chapters) if (s.offsetTop <= mid) id = s.id;
    setActive(id);
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } };
  window.addEventListener('scroll', () => { queue(); scheduleSnap(); }, { passive: true });
  window.addEventListener('resize', () => { scene && scene.resize && scene.resize(); syncTopDown(); drawClouds(); lastT = -1; parts.forEach((c) => (c.last = -1)); if (stage || stageWanted()) keepId = keepId || current; queue(); });
  window.addEventListener('pointermove', (e) => {
    if (scene && scene.setPointer && !reduced) scene.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  }, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawClouds);

  // ---------- navigation ----------
  let pend = -1, pendT = 0, pendDur = 2500; // the sheet the last go() is heading for, so a second press during the glide goes one further
  // seconds for a glide of that many pixels in stage mode: about 2.4 s from one sheet to the next, a little longer for a long jump
  const glideDur = (dist) => Math.max(0.55, Math.min(3.2, 2.4 * Math.pow(dist / (innerHeight * 2.2), 0.6)));
  const turnEase = (t) => t - 0.8 * Math.sin(4 * Math.PI * t) / (4 * Math.PI); // slow, fast, slow, fast, slow
  function glide(y, instant, dur, ease) {
    if (window.LF.scrollTo) window.LF.scrollTo(y, !!(instant || reduced), dur, ease);
    else window.scrollTo({ top: y, behavior: instant || reduced ? 'auto' : 'smooth' });
  }
  function go(id, instant) {
    const sec = document.getElementById(id);
    if (!sec) return;
    const y1 = holdY(sec), y0 = window.scrollY, quick = !!(instant || reduced);
    // a sheet turn is slow in the middle, so the title card can be read: the sheets slide, the page lingers, the next sheet slides in
    const far = stage && !quick && Math.abs(y1 - y0) >= innerHeight * 1.2;
    const dur = far ? Math.min(6, 4.6 * Math.pow(Math.abs(y1 - y0) / (innerHeight * 2.2), 0.3)) : stage && !quick ? glideDur(Math.abs(y1 - y0)) : undefined;
    pend = ids.indexOf(id); pendT = performance.now(); pendDur = (dur || 1.9) * 1000 + 300;
    nav = stage && !quick && Math.abs(y1 - y0) > 4 ? { from: current, to: id, y0, y: y1, seen: pendT } : null;
    glide(y1, quick, dur, far ? turnEase : undefined);
    scheduleSnap();
    try { history.replaceState(null, '', '#' + id); } catch (err) { /* sandboxed viewers */ }
  }
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href').slice(1);
    if (id === 'sources') { e.preventDefault(); openSources(true); return; }
    if (document.getElementById(id)) { e.preventDefault(); go(id); }
  }));
  function step(dir) {
    const y = window.scrollY + 2;
    const holds = chapters.map(holdY);
    let i = dir > 0 ? holds.findIndex((h) => h > y + 4) : holds.map((h, k) => [h, k]).filter(([h]) => h < y - 4).pop()?.[1];
    if (i === undefined || i < 0) i = dir > 0 ? ids.length - 1 : 0;
    if (pend >= 0 && performance.now() - pendT < pendDur) i = Math.max(0, Math.min(ids.length - 1, pend + dir));
    go(ids[i]);
  }

  // ---------- spec book ----------
  const drawer = $('#pressbox'), scrim = $('#scrim');
  let lastFocus = null;
  function openSources(on) {
    if (on && !drawer.classList.contains('open')) lastFocus = document.activeElement;
    drawer.classList.toggle('open', on); scrim.classList.toggle('on', on);
    drawer.setAttribute('aria-hidden', String(!on));
    if (on) $('#close-sources').focus(); else if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  // open the spec book at one works-cited entry and mark it for 2 s
  let refT = 0;
  function openRef(key) {
    const el = document.getElementById('ref-' + key);
    openSources(true);
    if (!el) return;
    const sb = $('#sources-body');
    sb.scrollTop += el.getBoundingClientRect().top - sb.getBoundingClientRect().top - 14;
    $$('.src.is-target', sb).forEach((s) => s.classList.remove('is-target'));
    el.classList.add('is-target');
    el.focus({ preventScroll: true });
    clearTimeout(refT); refT = setTimeout(() => el.classList.remove('is-target'), 2000);
  }
  // citations, key tags and sheet links are also added by scripts (score rows, slider notes), so one listener serves them all
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('.cite[data-ref], .key-tag, .sheet-link[data-go]');
    if (!t) return;
    e.preventDefault();
    if (t.matches('.cite')) { e.stopPropagation(); openRef(t.dataset.ref); }
    else if (t.matches('.key-tag')) go('legend');
    else { openSources(false); go(t.dataset.go); }
  });
  $$('.key-tag').forEach((k) => { k.tabIndex = 0; k.setAttribute('role', 'link'); if (!k.title && KEYS[k.dataset.key]) k.title = KEYS[k.dataset.key][1]; });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.key-tag')) { e.preventDefault(); go('legend'); }
  });
  $('#btn-sources').addEventListener('click', () => openSources(!drawer.classList.contains('open')));
  $('#close-sources').addEventListener('click', () => openSources(false));
  $$('[data-open-sources]').forEach((b) => b.addEventListener('click', () => openSources(true)));
  scrim.addEventListener('click', () => openSources(false));

  // ---------- presenter ----------
  const timer = $('#timer');
  let timerOn = false, tStart = 0, tBudget = 0, tRAF = 0;
  function timerStart(id) {
    const sec = document.getElementById(id);
    tBudget = +(sec && sec.dataset.secs) || 0;
    tStart = performance.now();
    $('#timer-label').textContent = labels[id] || '';
  }
  function timerLoop() {
    if (!timerOn) return;
    const left = tBudget - (performance.now() - tStart) / 1000;
    const a = Math.abs(Math.ceil(left));
    $('#timer-val').textContent = (left < 0 ? '+' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0');
    timer.classList.toggle('over', left < 0);
    tRAF = requestAnimationFrame(timerLoop);
  }
  function toggleTimer(on = !timerOn) {
    timerOn = on; timer.classList.toggle('on', on);
    document.body.classList.toggle('timing', on); // the timer sits in the HUD where the brand's subtitle is
    cancelAnimationFrame(tRAF);
    if (on) { timerStart(current); timerLoop(); }
  }
  function togglePresenter() {
    const on = document.body.classList.toggle('presenter');
    $('#btn-presenter').setAttribute('aria-pressed', String(on));
    toggleTimer(on);
  }
  $('#btn-presenter').addEventListener('click', togglePresenter);
  $('#btn-motion').setAttribute('aria-pressed', String(reduced));
  $('#btn-motion').addEventListener('click', () => {
    try { localStorage.setItem('lf-motion', reduced ? 'on' : 'off'); } catch (err) { /* private mode: the link below still works */ }
    location.replace(location.pathname + '?motion=' + (reduced ? 'on' : 'off') + location.hash);
  });
  const keys = $('#keys');
  $('#btn-keys').addEventListener('click', () => (keys.hidden = !keys.hidden));
  keys.addEventListener('click', () => (keys.hidden = true));
  // after a mouse click on a control, Space and the arrows go back to moving between sheets (keyboard activation has detail 0 and keeps its focus)
  document.addEventListener('click', (e) => {
    const b = e.detail && e.target.closest && e.target.closest('.hud .tool, .stop, .srow-h');
    if (b) b.blur();
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input, textarea, select') && e.key !== 'Escape') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') { openSources(false); keys.hidden = true; return; }
    if (!keys.hidden) { if (k === '?') keys.hidden = true; else if (k === 'p' || k === 'P') $('#btn-presenter').click(); return; } // no sheet changes behind the keys overlay
    if (drawer.classList.contains('open')) return;
    const map = { '0': 'kickoff', l: 'legend', L: 'legend', '1': 'panel-1', '2': 'panel-2', '3': 'panel-3', '4': 'panel-4', '5': 'panel-5', f: 'final', F: 'final', q: 'questions', Q: 'questions', Home: 'top' };
    const onButton = e.target.closest && e.target.closest('button, a, summary, [role=button], [role=link]');
    if (map[k]) { e.preventDefault(); go(map[k]); }
    else if (k === 'ArrowRight' || k === 'PageDown' || k === 'ArrowDown' || (k === ' ' && !onButton)) { e.preventDefault(); step(1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (k === 's' || k === 'S') openSources(true);
    else if (k === 't' || k === 'T') toggleTimer();
    else if (k === 'p' || k === 'P') togglePresenter();
    else if ((k === 'v' || k === 'V') && current === 'panel-1') revealVote();
    else if (k === '?') keys.hidden = !keys.hidden;
  });

  // ---------- start ----------
  glueCites();
  renderCitedOn();
  const start = shot || location.hash.slice(1);
  if (start === 'sources') openSources(true);
  else if (start && document.getElementById(start) && start !== 'top') {
    // The browser's own jump to the #hash can run later (after load, or after a late layout) and leave the page at the
    // section top with no sheet showing. Until the viewer does something, or 4 s pass, the page is put back on the hold point.
    const sec = document.getElementById(start);
    const land = () => { go(start, true); if (shot) enterChapter(start); onScroll(); };
    requestAnimationFrame(land);
    let settling = true;
    const settled = () => { settling = false; window.removeEventListener('scroll', reland); };
    const reland = () => { if (settling && Math.abs(window.scrollY - holdY(sec)) > 2) land(); };
    window.addEventListener('scroll', reland, { passive: true });
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((t) => window.addEventListener(t, settled, { once: true, passive: true }));
    setTimeout(settled, 4000);
  }
  onScroll();
})();
