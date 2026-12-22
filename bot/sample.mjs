export const sample = {
  viewer: 'demo14', since: '1 Oct 2026', updated: '08:30 UTC',
  // Name, lifetime minutes, streak, minutes over the last 30 days, 7 days and 24 hours.
  members: [
    ['Sam Rivera', 1152, 6, 683, 114, 32], ['Jo Park', 965, 11, 721, 172, 21],
    ['Lee Morgan', 890, 5, 491, 120, 18], ['Amara Okafor', 823, 4, 405, 63, 7],
    ['Noah Brooks', 791, 3, 348, 86, 13], ['Mia Chen', 736, 6, 538, 165, 45],
    ['Ravi Patel', 654, 2, 460, 57, 0], ['Ivy Nguyen', 612, 1, 250, 33, 26],
    ['Oscar Mills', 576, 3, 432, 142, 38], ['Ella Shah', 555, 5, 324, 73, 16],
    ['Jules Hart', 544, 1, 177, 55, 0], ['Kai Evans', 511, 3, 251, 42, 12],
    ['Zoe Garcia', 480, 0, 288, 34, 0], ['Alex Kim', 462, 8, 381, 137, 52],
    ['Leah Davis', 439, 1, 230, 28, 6], ['Evan Woods', 401, 2, 196, 51, 11],
    ['Tia Singh', 385, 1, 135, 23, 8], ['Theo Bell', 364, 4, 185, 87, 9],
    ['Cleo Lewis', 341, 0, 110, 0, 0], ['Milo Clark', 300, 2, 96, 42, 10],
    ['Yara Ali', 286, 0, 174, 0, 0], ['Isla Jones', 253, 1, 56, 33, 22],
    ['Ruby Reed', 233, 1, 110, 15, 0], ['Finn King', 208, 0, 0, 0, 0]
  ].map(([name, minutes, days, month, week, day], i) => ({
    id: 'demo' + (i + 1), name, seconds: minutes * 60, days, activeToday: false,
    recentSeconds: { month: month * 60, week: week * 60, day: day * 60 }
  }))
}
