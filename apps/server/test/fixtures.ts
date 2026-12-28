/** Answers in the shape of the real APIs, for made-up records. */

export const discogsHit = {
  id: 900,
  type: "release",
  title: "Marla Quist (2) - Night Ferry - Live",
  year: "1974",
  country: "UK",
  label: ["Fathom (3)", "Fathom Ltd."],
  catno: "FTH-1021",
  barcode: ["5 012345 678900", "FTH 1021 A-1"],
  format: ["Vinyl", "LP", "Album"],
  formats: [{ name: "Vinyl", qty: "1", text: "Pink", descriptions: ["LP", "Album"] }],
  master_id: 70,
  thumb: "https://i.discogs.com/small.jpeg",
  cover_image: "https://i.discogs.com/large.jpeg",
};

export const discogsRelease = {
  id: 900,
  title: "Night Ferry",
  artists: [
    { name: "Marla Quist (2)", anv: "", join: "&" },
    { name: "Bay Ensemble", anv: "The Bay Ensemble", join: "" },
  ],
  extraartists: [
    { name: "Theo Lund", role: "Producer, Mixed By" },
    { name: "Ada Holm", role: "Artwork" },
  ],
  labels: [{ name: "Fathom (3)", catno: "FTH-1021" }],
  formats: [{ name: "Vinyl", qty: "2", text: "Pink", descriptions: ["LP", "Album"] }],
  genres: ["Folk"],
  year: 1974,
  country: "UK",
  master_id: 70,
  identifiers: [
    { type: "Barcode", value: "5 012345 678900" },
    { type: "Matrix / Runout", value: "FTH 1021 A-1", description: "Side A" },
  ],
  tracklist: [
    { position: "A1", type_: "track", title: "Harbour Lights", duration: "4:12" },
    { position: "", type_: "index", title: "Suite", duration: "", sub_tracks: [{ position: "A2.a", type_: "track", title: "Dawn", duration: "" }] },
  ],
  images: [
    { type: "secondary", uri: "https://i.discogs.com/back.jpeg" },
    { type: "primary", uri: "https://i.discogs.com/front.jpeg" },
  ],
};

export const musicBrainzRelease = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Glasshouse",
  disambiguation: "clear vinyl",
  date: "2019-03-01",
  country: "FR",
  barcode: "720642442517",
  "artist-credit": [{ name: "Ines Moreau", joinphrase: " & " }, { name: "Ohm Choir" }],
  "label-info": [{ "catalog-number": "[none]", label: { name: "Kelp" } }],
  "release-group": {
    id: "22222222-2222-4222-8222-222222222222",
    genres: [
      { name: "jazz", count: 5 },
      { name: "folk jazz", count: 9 },
    ],
  },
  media: [
    { format: "CD", tracks: [{ number: "1", title: "Pane", length: 61000 }] },
    { format: '12" Vinyl', tracks: [{ number: "A1", title: "Pane", length: 61000 }] },
    { format: '12" Vinyl', tracks: [{ number: "C1", title: "Frame", length: null }] },
  ],
};
