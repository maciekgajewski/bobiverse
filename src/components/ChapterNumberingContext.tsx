import { createContext, useContext, type ReactNode } from "react";
import {
  NO_PARTS,
  type ChapterNumbering,
} from "../narrative/chapter-numbering";

// BOB-20261206-C74S5X: the book parts that chapter labels depend on. The app
// provides the numbering built from `books.json` once; without a provider
// (isolated component tests) no book has parts, so labels keep their
// book-wide form.
const ChapterNumberingContext = createContext<ChapterNumbering>(NO_PARTS);

export function ChapterNumberingProvider({
  numbering,
  children,
}: {
  numbering: ChapterNumbering;
  children: ReactNode;
}) {
  return (
    <ChapterNumberingContext.Provider value={numbering}>
      {children}
    </ChapterNumberingContext.Provider>
  );
}

export function useChapterNumbering(): ChapterNumbering {
  return useContext(ChapterNumberingContext);
}
