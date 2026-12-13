// Data layer: team identity. Swap this file (and drive.js) to change teams.
// Colors from nflverse teams_colors_logos.csv. No logos are drawn anywhere.
export const TEAMS = {
  NYG: {
    abbr: 'NYG', city: 'NEW YORK', nick: 'GIANTS',
    // Super Bowl XLII: Giants in road whites
    jersey: '#f4f1e6', number: '#0B2265', trim: '#A71930', pants: '#a5acaf',
    socks: '#0B2265', helmet: '#0B2265', stripe: '#A71930', mask: '#a5acaf',
    endzone: '#0B2265', endzoneText: '#f4f1e6',
  },
  NE: {
    abbr: 'NE', city: 'NEW ENGLAND', nick: 'PATRIOTS',
    jersey: '#002244', number: '#f4f1e6', trim: '#C60C30', pants: '#b0b7bc',
    socks: '#002244', helmet: '#b0b7bc', stripe: '#002244', mask: '#002244',
    endzone: '#002244', endzoneText: '#f4f1e6',
  },
};

// Real 2007 roster names, by number (nflverse roster_2007.csv)
export const ROSTER = {
  NYG: { 10: 'E. Manning', 27: 'B. Jacobs', 44: 'A. Bradshaw', 66: 'D. Diehl', 69: 'R. Seubert', 60: "S. O'Hara",
    76: 'C. Snee', 67: 'K. McKenzie', 89: 'K. Boss', 17: 'P. Burress', 81: 'A. Toomer', 85: 'D. Tyree', 12: 'S. Smith' },
  NE: { 93: 'R. Seymour', 75: 'V. Wilfork', 94: 'T. Warren', 97: 'J. Green', 96: 'A. Thomas', 50: 'M. Vrabel',
    22: 'A. Samuel', 27: 'E. Hobbs', 31: 'B. Meriweather', 37: 'R. Harrison', 36: 'J. Sanders' },
};
