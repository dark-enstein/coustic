export interface Segment {
  start: number; // seconds
  end: number;   // seconds
}

export interface SongResult {
  track_id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  score: number;
  matched_segment: Segment;
  query_segment: Segment;
}

export type Message =
  | { type: "user"; url: string; durationMs: number }
  | { type: "results"; allItems: SongResult[]; topK: number }
  | { type: "error"; text: string }
  | { type: "searching" };
