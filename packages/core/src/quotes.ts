export type Quote = { text: string; author?: string };

export const QUOTES: Quote[] = [
  { text: "Small steps still move you forward." },
  { text: "You can begin again, right here." },
  { text: "Make room for what matters today." },
  { text: "Progress is built one kind choice at a time." },
  { text: "A little clarity can change the whole day." },
  { text: "Keep showing up for the life you want." },
  { text: "Done is a direction, not a destination." },
  { text: "Take the next doable step." },
  { text: "You have handled hard things before." },
  { text: "Focus on what is yours to do." },
  { text: "Every page starts with one line." },
  { text: "Steady is a strong way to move." },
  { text: "You do not need to solve everything at once." },
  { text: "Give your attention to the next good thing." },
  { text: "Your effort counts, even when it is quiet." },
  { text: "Well done is better than well said.", author: "Benjamin Franklin" },
  { text: "Lost time is never found again.", author: "Benjamin Franklin" },
  { text: "An ounce of prevention is worth a pound of cure.", author: "Benjamin Franklin" },
  { text: "The journey of a thousand miles begins with one step." },
  { text: "Fortune favors the bold." },
  { text: "Actions speak louder than words." },
  { text: "A stitch in time saves nine." },
  { text: "Where there is a will, there is a way." },
  { text: "Fall seven times, stand up eight." },
  { text: "Slow and steady wins the race." },
  { text: "Make hay while the sun shines." },
  { text: "Rome wasn't built in a day." },
  { text: "Necessity is the mother of invention." },
  { text: "Better late than never." },
  { text: "Many hands make light work." },
  { text: "Good things come to those who wait." },
  { text: "Do what you can, with what you have, where you are.", author: "Theodore Roosevelt" },
  { text: "Believe you can and you're halfway there.", author: "Theodore Roosevelt" },
  { text: "Keep your eyes on the stars, and your feet on the ground.", author: "Theodore Roosevelt" },
  { text: "Well begun is half done." },
  { text: "Genius is one percent inspiration and ninety-nine percent perspiration.", author: "Thomas Edison" },
  { text: "Great things are done by a series of small things brought together.", author: "Vincent van Gogh" },
  { text: "Measure twice, cut once." },
  { text: "Every cloud has a silver lining." },
  { text: "Nothing ventured, nothing gained." },
];

export function pickQuote(count: number, avoid?: number, random = Math.random): number {
  if (count <= 1) return 0;
  const index = Math.floor(random() * count);
  return index === avoid ? (index + 1) % count : index;
}
