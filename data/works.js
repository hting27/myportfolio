// Data for all projects and notes. To add an entry, insert it at the top of the array (see CLAUDE.md).
const WORKS = [
  {
    id: "professor-email-helper",
    type: "tool",
    title: "Email to Professor Helper",
    summary: "Turns a casual note into a polite Traditional Chinese email to a professor, using an LLM that runs in your browser.",
    tags: ["LLM", "Transformers.js", "Qwen2.5", "JavaScript"],
    date: "2026-12-20",
    link: "works/professor-email-helper.html"
  },
  {
    id: "youbike-availability-forecast",
    type: "tool",
    title: "Will There Still Be a Bike? YouBike Availability Forecast",
    summary: "Forecasts the chance of finding a YouBike or a free dock at any Taipei station in 10, 20 or 30 minutes, using live data.",
    tags: ["Machine Learning", "scikit-learn", "Open Data", "JavaScript"],
    date: "2026-12-12",
    link: "works/youbike-availability-forecast.html"
  },
  {
    id: "pinball",
    type: "game",
    title: "Cardboard Pinball",
    summary: "A cardboard-themed pinball game with keyboard and touch controls, score multipliers, jackpots, and a multiball mode.",
    tags: ["Pinball", "HTML Canvas", "Keyboard & Touch"],
    date: "2026-12-03",
    link: "https://hting27.github.io/pinball/",
    external: true,
    image: "images/pinball-1.jpg?v=clean-20261203",
    imageAlt: "A cardboard pinball table with bottle-cap bumpers, flippers, and a score display."
  },
  {
    id: "taiwan-invoice-checker",
    type: "tool",
    title: "Taiwan Invoice Prize Checker",
    summary: "A browser version of my Python invoice checker, with official draw numbers, suffix matching, and a session prize total.",
    tags: ["Python", "Tkinter", "Web Scraping", "JavaScript"],
    date: "2026-12-03",
    link: "works/taiwan-invoice-checker.html"
  },
  {
    id: "handwritten-digit-recognition",
    type: "project",
    title: "Handwritten Digit Recognition",
    summary: "Draw a digit and recognize it in your browser using the trained model. The supplied model reaches 95.93% MNIST test accuracy.",
    tags: ["TensorFlow", "Keras", "MNIST", "JavaScript"],
    date: "2026-12-03",
    link: "works/handwritten-digit-recognition.html"
  },
  {
    id: "league-of-legends-team",
    type: "tool",
    title: "League of Legends Team Builder",
    summary: "A League of Legends team builder with Riot ID or screenshot import, role-aware grouping, and multiple game modes.",
    tags: ["League of Legends", "Team Builder", "Screenshot Import"],
    date: "2026-12-03",
    link: "https://hting27.github.io/League-of-Legends-team/",
    external: true,
    image: "images/league-of-legends-team-1.jpg",
    imageAlt: "League of Legends team builder with grouping preferences, server selection, and screenshot import."
  },
  {
    id: "pixel-dash",
    type: "game",
    title: "Pixel Dash",
    summary: "A pixel-art endless runner with coins, an outfit shop, and a three-heart life system.",
    tags: ["Endless Runner", "Pixel Art"],
    date: "2026-12-03",
    link: "https://hting27.github.io/pixel_dash/",
    external: true,
    image: "images/pixel-dash-1.jpg",
    imageAlt: "Pixel Dash title screen with a pixel-art runner, coins, and a night sky."
  },
  {
    id: "whack-a-mole",
    type: "game",
    title: "Mole Meadow: Whack-a-Mole",
    summary: "A 30-second whack-a-mole challenge with combo multipliers, two difficulty modes, and a leaderboard.",
    tags: ["Arcade", "Reflexes", "Combo Scoring"],
    date: "2026-12-03",
    link: "https://hting27.github.io/whack-a-mole/",
    external: true,
    image: "images/whack-a-mole-1.jpg",
    imageAlt: "Mole Meadow game board with nine holes and three cartoon hamsters."
  },
  {
    id: "moonlit-tarot",
    type: "game",
    title: "Moonlit Tarot",
    summary: "A moonlit tarot experience with card spreads, a card library, and a reading journal.",
    tags: ["Tarot", "Card Spreads", "Card Library"],
    date: "2026-12-03",
    link: "https://hting27.github.io/moonlit-tarot/",
    external: true,
    image: "images/moonlit-tarot-1.jpg",
    imageAlt: "Moonlit Tarot reading room with a crystal ball, candles, and purple curtains."
  },
  {
    id: "linebye-smart-temple",
    type: "project",
    title: "LINEBYE Smart Temple",
    showDate: true,
    summary: "Brings fortune-slip drawing, prayer-lamp lighting and AI fortune-slip interpretation into LINE.",
    award: "Champion, 2026 LINE AI Innovation & Entrepreneurship Competition",
    pinned: true,
    tags: ["LINE API", "LIFF", "LLM", "ComfyUI"],
    date: "2026-10-15",
    link: "works/linebye-smart-temple.html"
  },
  {
    id: "apple-quality-cnn",
    type: "project",
    title: "Fresh vs. Rotten Apple Classification with a PyTorch CNN",
    summary: "A PyTorch CNN achieving 98.19% test accuracy and 0.981 macro F1, with data deduplication and validation-based checkpoint selection.",
    tags: ["PyTorch", "CNN", "Image Classification"],
    date: "2026-11-04",
    link: "works/apple-quality-cnn.html"
  },
  {
    id: "tool-use-agent",
    type: "project",
    title: "Everyday Assistant: A Tool-Use Agent",
    summary: "An LLM agent that decides whether to use a calculator, a time lookup or a BMI calculator, then answers based on the tool output.",
    tags: ["Python", "Gradio", "LLM", "Tool Use"],
    date: "2026-11-09",
    link: "works/tool-use-agent.html"
  },
  {
    id: "ai-agent-patterns",
    type: "note",
    hidden: true,
    title: "Three AI Agent Design Patterns",
    summary: "The concepts behind Reflection, Tool Use and Planning, and how they differ.",
    tags: ["AI Agents", "Course Notes"],
    date: "2026-11-05",
    link: "works/ai-agent-patterns.html"
  },
  {
    id: "reflection-agent",
    type: "project",
    title: "Social Media Post Reflection Agent",
    summary: "The LLM drafts a post, critiques its own draft, then revises it into a second version.",
    tags: ["Python", "Gradio", "Reflection"],
    date: "2026-10-29",
    link: "works/reflection-agent.html"
  }
];
