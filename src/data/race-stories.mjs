// Editorial pilot: only verified 2027 public profiles; source links and original chapter timings reviewed 2026-12-28.
// These are stories published in 2026, not current edition race conditions. Fail closed on identity changes.
export const RACE_STORIES = [
  {
    "edition": {
      "year": "2027",
      "row": "2",
      "date": "2027-01-09",
      "title": "Knap Trail 2027 - Slovenski zimski trail"
    },
    "episode": 323,
    "published": "2026-09-24",
    "durationMinutes": 78,
    "show": "Zagret za tek",
    "author": "Marko Roblek",
    "guest": "Leon Cestnik",
    "spotifyId": "47CUaMsgPvIma5cmwazYSC",
    "sourceUrl": "https://podcasti.si/zagret-za-tek/ep/323-leon-cestnik-knap-trail-knapovska-pot-dolgi-teki-kratke-zgodbe-in-peka-pic/",
    "startSeconds": 2205,
    "chapter": {
      "sl": "Nastanek Knap Traila",
      "en": "How Knap Trail began"
    },
    "title": {
      "sl": "Leon Cestnik: od Knapovske poti do Knap Traila",
      "en": "Leon Cestnik: from the Knapovska route to Knap Trail"
    },
    "summary": {
      "sl": "Kako je nastal Knap Trail in zakaj je povezan z zasavsko tradicijo.",
      "en": "How Knap Trail began and why it is connected to Zasavje’s local traditions."
    }
  },
  {
    "edition": {
      "year": "2027",
      "row": "36",
      "date": "2027-06-12",
      "title": "Snežnik Trails 2027"
    },
    "episode": 300,
    "published": "2026-04-15",
    "durationMinutes": 63,
    "show": "Zagret za tek",
    "author": "Marko Roblek",
    "guest": "Julia Možina",
    "spotifyId": "7blpIRcQG1svNkjmwYcgkW",
    "sourceUrl": "https://podcasti.si/zagret-za-tek/ep/300-tekacsi-st-61-sneznik-trails-in-slovenski-gozdarski-trail/",
    "startSeconds": 1605,
    "chapter": {
      "sl": "Snežnik Trails",
      "en": "Snežnik Trails"
    },
    "title": {
      "sl": "Julia Možina o Snežnik Trails",
      "en": "Julia Možina on Snežnik Trails"
    },
    "summary": {
      "sl": "Pogovor o trail prireditvi nad Ilirsko Bistrico in o tem, kaj tekače vabi v ta del Slovenije.",
      "en": "A conversation about the trail race above Ilirska Bistrica and what makes the area worth discovering."
    }
  },
  {
    "edition": {
      "year": "2027",
      "row": "41",
      "date": "2027-08-28",
      "title": "3. Slovenski gozdarski trail"
    },
    "episode": 300,
    "published": "2026-04-15",
    "durationMinutes": 63,
    "show": "Zagret za tek",
    "author": "Marko Roblek",
    "guest": "Matija Špacapan",
    "spotifyId": "7blpIRcQG1svNkjmwYcgkW",
    "sourceUrl": "https://podcasti.si/zagret-za-tek/ep/300-tekacsi-st-61-sneznik-trails-in-slovenski-gozdarski-trail/",
    "startSeconds": 2825,
    "chapter": {
      "sl": "Slovenski gozdarski trail",
      "en": "Slovenian Forest Trail"
    },
    "title": {
      "sl": "Matija Špacapan o Slovenskem gozdarskem trailu",
      "en": "Matija Špacapan on the Slovenian Forest Trail"
    },
    "summary": {
      "sl": "Spoznajte zgodbo trail prireditve na Rogli, kjer tekače pričakajo gozdovi in pohorske planje.",
      "en": "Discover the story of the trail race on Rogla, set among Pohorje forests and mountain meadows."
    }
  },
  {
    "edition": {
      "year": "2027",
      "row": "47",
      "date": "2027-10-17",
      "title": "31. NLB Ljubljanski maraton"
    },
    "episode": 321,
    "published": "2026-09-07",
    "durationMinutes": 70,
    "show": "Zagret za tek",
    "author": "Marko Roblek",
    "guest": "Andrej Razdrih, Branko Gradišnik, Francka Trobec, Gojko Zalokar",
    "spotifyId": "5k69podqahOGgQ54hOv95p",
    "sourceUrl": "https://podcasti.si/zagret-za-tek/ep/321-kako-se-je-rodil-ljubljanski-maraton/",
    "startSeconds": 0,
    "chapter": null,
    "title": {
      "sl": "Kako je nastal Ljubljanski maraton",
      "en": "How the Ljubljana Marathon began"
    },
    "summary": {
      "sl": "Štirje soustvarjalci ob jubileju pripovedujejo, kako se je ideja o mestnem maratonu uresničila na ljubljanskih ulicah.",
      "en": "Four of the people behind the marathon recall how the idea of a city race became reality."
    }
  }
];

export function getRaceStories(event, catalogue = RACE_STORIES) {
  if (!event || !['2027'].includes(event.year)) return [];
  return catalogue.filter(({edition}) => event.year === edition.year &&
    event.row === edition.row && event.date === edition.date && event.title === edition.title);
}

export function formatStoryTime(seconds) {
  const hours = Math.floor(seconds/3600);
  const minutes = Math.floor(seconds/60)%60;
  const rest = String(seconds%60).padStart(2,'0');
  return hours ? hours + ':' + String(minutes).padStart(2,'0') + ':' + rest : minutes + ':' + rest;
}

export function storySpotifyUrls(story) {
  if (!/^[A-Za-z0-9]{22}$/.test(story.spotifyId) || !Number.isInteger(story.startSeconds) || story.startSeconds < 0 ||
      story.startSeconds >= story.durationMinutes * 60) throw new Error('Invalid story episode or timestamp');
  const episode = 'https://open.spotify.com/episode/' + story.spotifyId;
  // Spotify's generated episode embed supports the start time option (seconds).
  const embed = 'https://open.spotify.com/embed/episode/' + story.spotifyId + '?t=' + story.startSeconds;
  return { episode, embed };
}
