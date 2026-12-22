// Season data. Edit this file to move players between tiers or fix the schedule.

export const SEASON = {
  id: 's5',
  label: 'Season 5',
  // Teams (picks + winner call) lock when the premiere starts.
  lockAt: '2027-01-14T21:00:00-05:00',
};

// blurb: shown at the top of each tier while drafting.
export const TIERS = [
  { id: 1, name: 'Headliners', blurb: 'The most famous faces in the castle: stars of stage, screen, sport and music. Big names make big targets.' },
  { id: 2, name: 'Big names', blurb: 'Well-known faces from TV, sport and drag. Recognizable, but with less of a spotlight on them.' },
  { id: 3, name: 'Reality royalty', blurb: 'Reality TV stars who know how to work a room, read a rivalry and stay in the story.' },
  { id: 4, name: 'Game veterans', blurb: "They've played strategy games on TV before. They know the game, and everyone knows they know it." },
  { id: 5, name: 'Wildcards', blurb: 'Lesser-known names and fresh faces. Easy to overlook, and anyone can go the distance.' },
];

// Names only: no photos, logos or show imagery.
// Every tier needs at least 4 players, or a 4-person draft league can't finish.
export const PLAYERS = [
  { id: 'kristin-chenoweth', name: 'Kristin Chenoweth', tier: 1, knownFor: 'Broadway, TV and film' },
  { id: 'dominic-monaghan', name: 'Dominic Monaghan', tier: 1, knownFor: 'Actor, Lost' },
  { id: 'chloe-kim', name: 'Chloe Kim', tier: 1, knownFor: 'Olympic snowboarder' },
  { id: 'casey-wilson', name: 'Casey Wilson', tier: 1, knownFor: 'Comedy actress' },
  { id: 'cody-simpson', name: 'Cody Simpson', tier: 1, knownFor: 'Singer-songwriter' },

  { id: 'bianca-del-rio', name: 'Bianca Del Rio', tier: 2, knownFor: "RuPaul's Drag Race" },
  { id: 'joey-graziadei', name: 'Joey Graziadei', tier: 2, knownFor: 'The Bachelor' },
  { id: 'rashad-jennings', name: 'Rashad Jennings', tier: 2, knownFor: 'Former NFL running back' },
  { id: 'johnny-sibilly', name: 'Johnny Sibilly', tier: 5, knownFor: 'Actor, Hacks' },
  { id: 'iain-stirling', name: 'Iain Stirling', tier: 2, knownFor: 'Love Island narrator' },

  { id: 'gizelle-bryant', name: 'Gizelle Bryant', tier: 3, knownFor: 'RHOP' },
  { id: 'cynthia-bailey', name: 'Cynthia Bailey', tier: 3, knownFor: 'RHOA alum' },
  { id: 'bronwyn-newport', name: 'Bronwyn Newport', tier: 3, knownFor: 'RHOSLC' },
  { id: 'craig-conover', name: 'Craig Conover', tier: 3, knownFor: 'Southern Charm' },
  { id: 'whitney-leavitt', name: 'Whitney Leavitt', tier: 3, knownFor: 'Secret Lives of Mormon Wives' },

  { id: 'taylor-hale', name: 'Taylor Hale', tier: 4, knownFor: 'Big Brother winner' },
  { id: 'michele-fitzgerald', name: 'Michele Fitzgerald', tier: 4, knownFor: 'Survivor winner' },
  { id: 'q-burdette', name: 'Q Burdette', tier: 4, knownFor: 'Survivor' },
  { id: 'rachel-robinson', name: 'Rachel Robinson', tier: 4, knownFor: 'The Challenge' },

  { id: 'boman-martinez-reid', name: 'Boman Martinez-Reid', tier: 5, knownFor: 'TikTok creator' },
  { id: 'emira-dspain', name: "Emira D'Spain", tier: 5, knownFor: 'Next Gen NYC' },
  { id: 'jag-bains', name: 'Jag Bains', tier: 4, knownFor: 'Big Brother winner' },
  { id: 'jana-craig', name: 'JaNa Craig', tier: 5, knownFor: 'Love Island USA' },
];

// One captain per week. The premiere week has two episodes.
// Air times are 9 p.m. ET (EST until Mar 14, 2027, then EDT).
// Episode count after the premiere is an estimate: adjust when the schedule is confirmed.
export const WEEKS = [
  { week: 1, airAt: '2027-01-14T21:00:00-05:00', episodes: [1, 2] },
  { week: 2, airAt: '2027-01-21T21:00:00-05:00', episodes: [3] },
  { week: 3, airAt: '2027-01-28T21:00:00-05:00', episodes: [4] },
  { week: 4, airAt: '2027-02-04T21:00:00-05:00', episodes: [5] },
  { week: 5, airAt: '2027-02-11T21:00:00-05:00', episodes: [6] },
  { week: 6, airAt: '2027-02-18T21:00:00-05:00', episodes: [7] },
  { week: 7, airAt: '2027-02-25T21:00:00-05:00', episodes: [8] },
  { week: 8, airAt: '2027-03-04T21:00:00-05:00', episodes: [9] },
  { week: 9, airAt: '2027-03-11T21:00:00-05:00', episodes: [10] },
  { week: 10, airAt: '2027-03-18T21:00:00-04:00', episodes: [11], finale: true },
];

export const FINALE_EPISODE = 11;

export const playerById = Object.fromEntries(PLAYERS.map((p) => [p.id, p]));
export const tierById = Object.fromEntries(TIERS.map((t) => [t.id, t]));
