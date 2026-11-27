// The sounds a session asks for. The audio layer decides which of them the settings let through.

export type Cue =
  /** Ten seconds of rest left, between two sets. */
  | "warn"
  /** 3, 2 and 1 seconds left in a phase. */
  | "count"
  /** A rest between two sets is over. */
  | "end"
  /** An interval of work starts. */
  | "work"
  /** An interval of rest starts. */
  | "rest"
  /** The last interval is over. */
  | "done";
