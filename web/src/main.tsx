import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Eraser,
  Eye,
  Grid3X3,
  Home,
  LifeBuoy,
  List,
  Pause,
  PenLine,
  RotateCcw,
  Settings
} from "lucide-react";
import "./styles.css";

type Direction = "Across" | "Down";
type View = "games" | "puzzles" | "crossword";

type Game = {
  key: string;
  title: string;
  kind: "crossword" | "connections";
  implemented: boolean;
};

type PuzzleListing = {
  date: string;
  status: "not_started" | "in_progress" | "completed";
  status_label: string;
};

type Cell = {
  index: number;
  row: number;
  col: number;
  is_block: boolean;
  label: string;
  clue_ids: number[];
};

type Clue = {
  index: number;
  label: string;
  direction: Direction;
  cells: number[];
  text: string;
};

type Puzzle = {
  width: number;
  height: number;
  cells: Cell[];
  clues: Clue[];
};

type PuzzleMetadata = {
  title: string;
  publication_date: string;
  constructors: string[];
};

type Progress = {
  guesses: string[];
  correctness: Array<boolean | null>;
  elapsed_seconds: number;
  completed: boolean;
  completed_seconds: number | null;
};

type Toast = {
  id: number;
  tone: "warning";
  title: string;
  message: string;
};

type CompletionNotice = {
  elapsedSeconds: number;
};

const PAGE_SIZE = 30;
const CROSSWORD_TYPES = new Set(["mini", "midi", "crossword"]);

function App() {
  const [view, setView] = useState<View>("games");
  const [games, setGames] = useState<Game[]>([]);
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [puzzles, setPuzzles] = useState<PuzzleListing[]>([]);
  const [puzzlePage, setPuzzlePage] = useState(1);
  const [puzzleTotal, setPuzzleTotal] = useState(0);
  const [activeDate, setActiveDate] = useState("");
  const [metadata, setMetadata] = useState<PuzzleMetadata | null>(null);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [direction, setDirection] = useState<Direction>("Across");
  const [status, setStatus] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [completionNotice, setCompletionNotice] = useState<CompletionNotice | null>(null);
  const [loading, setLoading] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const filledWarningShown = useRef(false);
  const startedAt = useRef(Date.now());
  const progressRef = useRef<Progress | null>(null);
  const selectedIndexRef = useRef(0);
  const directionRef = useRef<Direction>("Across");
  const localRevision = useRef(0);

  const elapsedSeconds = progress
    ? Math.floor(currentElapsedMilliseconds() / 1000)
    : 0;

  useEffect(() => {
    fetchJson<{ games: Game[] }>("/api/games").then((data) => setGames(data.games));
  }, []);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    selectedIndexRef.current = selectedIndex;
  }, [selectedIndex]);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) {
        window.clearTimeout(toastTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedGame || view !== "puzzles") {
      return;
    }
    setLoading(true);
    fetchJson<{
      puzzles: PuzzleListing[];
      total: number;
    }>(`/api/crosswords/${selectedGame.key}/puzzles?page=${puzzlePage}&page_size=${PAGE_SIZE}`)
      .then((data) => {
        setPuzzles(data.puzzles);
        setPuzzleTotal(data.total);
      })
      .finally(() => setLoading(false));
  }, [selectedGame, puzzlePage, view]);

  useEffect(() => {
    if (!puzzle || !progress || progress.completed) {
      return;
    }
    const interval = window.setInterval(() => {
      setProgress((current) => (current ? { ...current } : current));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [puzzle, progress?.completed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (view !== "crossword" || !puzzle || !progress) {
        return;
      }

      if (/^[a-z]$/i.test(event.key)) {
        event.preventDefault();
        enterLetter(event.key);
      } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        moveSelection(event.key);
      } else if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        eraseLetter();
      } else if (event.key === "Tab" || event.key === " ") {
        event.preventDefault();
        toggleDirection();
      } else if (event.key === "Enter") {
        event.preventDefault();
        selectNextClue();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const currentClue = useMemo(() => {
    if (!puzzle) {
      return null;
    }
    return clueForCell(puzzle, selectedIndex, direction) ?? clueForCell(puzzle, selectedIndex, otherDirection(direction));
  }, [puzzle, selectedIndex, direction]);

  const activeCells = new Set(currentClue?.cells ?? []);
  const pageCount = Math.max(1, Math.ceil(puzzleTotal / PAGE_SIZE));

  async function openGame(game: Game) {
    setSelectedGame(game);
    setPuzzlePage(1);
    setStatus("");
    setView(game.implemented && CROSSWORD_TYPES.has(game.key) ? "puzzles" : "games");
    if (!game.implemented) {
      setStatus("Connections is ready in the menu; its play screen can plug in here next.");
    }
  }

  async function openPuzzle(date: string) {
    if (!selectedGame) {
      return;
    }
    setLoading(true);
    const data = await fetchJson<{
      metadata: PuzzleMetadata;
      puzzle: Puzzle;
      progress: Progress;
    }>(`/api/crosswords/${selectedGame.key}/puzzles/${date}`);
    const firstOpen = data.puzzle.cells.find((cell) => !cell.is_block)?.index ?? 0;
    setPuzzle(data.puzzle);
    setMetadata(data.metadata);
    setProgress(data.progress);
    progressRef.current = data.progress;
    setCompletionNotice(null);
    setSelectedIndex(firstOpen);
    selectedIndexRef.current = firstOpen;
    setDirection("Across");
    directionRef.current = "Across";
    setActiveDate(date);
    startedAt.current = Date.now();
    localRevision.current = 0;
    filledWarningShown.current = isFilled(data.puzzle, data.progress.guesses);
    setStatus(data.progress.completed ? "Puzzle completed." : "Type letters to solve.");
    setView("crossword");
    setLoading(false);
  }

  function scheduleSave(next: Progress, revision = localRevision.current) {
    if (!selectedGame || !activeDate) {
      return;
    }
    clearPendingSave();
    saveTimer.current = window.setTimeout(() => {
      saveProgress(next, revision);
    }, 350);
  }

  function clearPendingSave() {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
  }

  async function saveProgress(next: Progress, revision: number) {
    if (!selectedGame || !activeDate) {
      return;
    }
    const elapsedAtRequest = currentElapsedSeconds();
    const response = await fetchJson<{ progress: Progress }>(
      `/api/crosswords/${selectedGame.key}/puzzles/${activeDate}/progress`,
      {
        method: "PUT",
        body: JSON.stringify({
          guesses: next.guesses,
          correctness: next.correctness,
          elapsed_seconds: elapsedAtRequest
        })
      }
    );
    if (revision !== localRevision.current) {
      return;
    }
    const wasCompleted = next.completed;
    const wasFilled = puzzle ? isFilled(puzzle, next.guesses) : false;
    applyServerProgress(response.progress, { replaceEntries: false, elapsedFloor: elapsedAtRequest });
    if (response.progress.completed) {
      const completedSeconds = response.progress.completed_seconds ?? elapsedAtRequest;
      const message = `Puzzle completed in ${formatElapsed(completedSeconds)}.`;
      setStatus(message);
      if (!wasCompleted) {
        showCompletionNotice(completedSeconds);
      }
    } else if (wasFilled && !filledWarningShown.current) {
      filledWarningShown.current = true;
      const message = "Some letters are incorrect.";
      setStatus(message);
      showToast("warning", "Puzzle filled", message);
    }
  }

  function enterLetter(letter: string) {
    const currentProgress = progressRef.current;
    const currentIndex = selectedIndexRef.current;
    const currentDirection = directionRef.current;
    if (!puzzle || !currentProgress || currentProgress.correctness[currentIndex] === true) {
      return;
    }
    const guesses = [...currentProgress.guesses];
    const correctness = [...currentProgress.correctness];
    guesses[currentIndex] = letter.toUpperCase();
    correctness[currentIndex] = null;
    const nextIndex = nextEntryTarget(puzzle, currentIndex, currentDirection, correctness);
    setSelectedIndex(nextIndex.index);
    selectedIndexRef.current = nextIndex.index;
    setDirection(nextIndex.direction);
    directionRef.current = nextIndex.direction;
    const nextProgress = { ...currentProgress, guesses, correctness };
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    setStatus("");
    const revision = ++localRevision.current;
    if (isFilled(puzzle, guesses)) {
      clearPendingSave();
      checkGuesses(guesses, currentProgress.completed, revision);
    } else {
      scheduleSave(nextProgress, revision);
    }
  }

  function eraseLetter() {
    const currentProgress = progressRef.current;
    const currentIndex = selectedIndexRef.current;
    const currentDirection = directionRef.current;
    if (!puzzle || !currentProgress || currentProgress.correctness[currentIndex] === true) {
      return;
    }
    const guesses = [...currentProgress.guesses];
    const correctness = [...currentProgress.correctness];
    let index = currentIndex;
    if (guesses[index]) {
      guesses[index] = "";
      correctness[index] = null;
    } else {
      const previous = previousCellInClue(puzzle, currentIndex, currentDirection);
      if (previous !== null && correctness[previous] !== true) {
        index = previous;
        guesses[index] = "";
        correctness[index] = null;
        setSelectedIndex(index);
        selectedIndexRef.current = index;
      }
    }
    const nextProgress = { ...currentProgress, guesses, correctness };
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    setStatus("");
    const revision = ++localRevision.current;
    scheduleSave(nextProgress, revision);
  }

  function moveSelection(key: string) {
    if (!puzzle) {
      return;
    }
    if (direction === "Across" && (key === "ArrowUp" || key === "ArrowDown")) {
      if (clueForCell(puzzle, selectedIndex, "Down")) {
        setDirection("Down");
      }
      return;
    }
    if (direction === "Down" && (key === "ArrowLeft" || key === "ArrowRight")) {
      if (clueForCell(puzzle, selectedIndex, "Across")) {
        setDirection("Across");
      }
      return;
    }

    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0]
    };
    const [dr, dc] = deltas[key];
    let row = puzzle.cells[selectedIndex].row;
    let col = puzzle.cells[selectedIndex].col;
    while (true) {
      row += dr;
      col += dc;
      if (row < 0 || col < 0 || row >= puzzle.height || col >= puzzle.width) {
        break;
      }
      const index = row * puzzle.width + col;
      if (!puzzle.cells[index].is_block) {
        setSelectedIndex(index);
        break;
      }
    }
  }

  function toggleDirection() {
    if (!puzzle) {
      return;
    }
    const next = otherDirection(direction);
    if (clueForCell(puzzle, selectedIndex, next)) {
      setDirection(next);
    }
  }

  function selectNextClue() {
    if (!puzzle) {
      return;
    }
    const clueIds = puzzle.clues.filter((clue) => clue.direction === direction).map((clue) => clue.index);
    if (!clueIds.length) {
      return;
    }
    const current = currentClue;
    const currentPosition = current ? clueIds.indexOf(current.index) : -1;
    const next = puzzle.clues[clueIds[(currentPosition + 1) % clueIds.length]];
    setSelectedIndex(next.cells[0]);
  }

  function selectPreviousClue() {
    if (!puzzle) {
      return;
    }
    const clueIds = puzzle.clues.filter((clue) => clue.direction === direction).map((clue) => clue.index);
    if (!clueIds.length) {
      return;
    }
    const current = currentClue;
    const currentPosition = current ? clueIds.indexOf(current.index) : 0;
    const previous = puzzle.clues[clueIds[(currentPosition - 1 + clueIds.length) % clueIds.length]];
    setSelectedIndex(previous.cells[0]);
  }

  async function checkPuzzle() {
    const currentProgress = progressRef.current;
    if (!currentProgress) {
      return;
    }
    const revision = ++localRevision.current;
    await checkGuesses(currentProgress.guesses, currentProgress.completed, revision);
  }

  async function checkGuesses(guesses: string[], wasCompleted: boolean, revision: number) {
    if (!selectedGame || !activeDate || !progress) {
      return;
    }
    clearPendingSave();
    const elapsedAtRequest = currentElapsedSeconds();
    const response = await fetchJson<{
      filled: number;
      total: number;
      wrong: number;
      progress: Progress;
    }>(`/api/crosswords/${selectedGame.key}/puzzles/${activeDate}/check`, {
      method: "POST",
      body: JSON.stringify({ guesses, elapsed_seconds: elapsedAtRequest })
    });
    if (revision !== localRevision.current) {
      return;
    }
    applyServerProgress(response.progress, { replaceEntries: true, elapsedFloor: elapsedAtRequest });
    if (response.progress.completed) {
      const completedSeconds = response.progress.completed_seconds ?? elapsedAtRequest;
      const message = `Puzzle completed in ${formatElapsed(completedSeconds)}.`;
      setStatus(message);
      if (!wasCompleted) {
        showCompletionNotice(completedSeconds);
      }
    } else if (response.filled === 0) {
      setStatus("Nothing to check yet.");
    } else if (response.wrong === 0) {
      setStatus("All filled letters are correct so far.");
    } else {
      const message = `${response.wrong} filled letter${response.wrong === 1 ? "" : "s"} incorrect.`;
      setStatus(message);
      if (response.filled === response.total) {
        filledWarningShown.current = true;
        showToast("warning", "Puzzle filled", "Some letters are incorrect.");
      }
    }
  }

  async function revealPuzzle() {
    if (!selectedGame || !activeDate || !progress) {
      return;
    }
    const response = await fetchJson<{ progress: Progress }>(
      `/api/crosswords/${selectedGame.key}/puzzles/${activeDate}/reveal`,
      {
        method: "POST",
        body: JSON.stringify({ guesses: progress.guesses, elapsed_seconds: currentElapsedSeconds() })
      }
    );
    localRevision.current += 1;
    applyServerProgress(response.progress, { replaceEntries: true });
    setStatus("Puzzle revealed.");
  }

  async function clearPuzzle() {
    if (!selectedGame || !activeDate || !puzzle) {
      return;
    }
    const response = await fetchJson<{ progress: Progress }>(
      `/api/crosswords/${selectedGame.key}/puzzles/${activeDate}/progress`,
      { method: "DELETE" }
    );
    localRevision.current += 1;
    applyServerProgress(response.progress, { replaceEntries: true, elapsedFloor: 0 });
    setSelectedIndex(puzzle.cells.find((cell) => !cell.is_block)?.index ?? 0);
    selectedIndexRef.current = puzzle.cells.find((cell) => !cell.is_block)?.index ?? 0;
    setDirection("Across");
    directionRef.current = "Across";
    startedAt.current = Date.now();
    filledWarningShown.current = false;
    setCompletionNotice(null);
    setStatus("Puzzle cleared.");
  }

  function applyServerProgress(
    serverProgress: Progress,
    options: { replaceEntries?: boolean; elapsedFloor?: number } = {},
  ) {
    const currentProgress = progressRef.current;
    const replaceEntries = options.replaceEntries ?? true;
    const currentElapsedMs = currentElapsedMilliseconds();
    const serverElapsedMs = serverProgress.completed
      ? (serverProgress.completed_seconds ?? serverProgress.elapsed_seconds) * 1000
      : serverProgress.elapsed_seconds * 1000;
    const elapsedFloorMs = (options.elapsedFloor ?? 0) * 1000;
    const nextElapsedMs = Math.max(serverElapsedMs, elapsedFloorMs, currentElapsedMs);
    const nextElapsedSeconds = Math.floor(nextElapsedMs / 1000);
    const nextElapsedRemainderMs = nextElapsedMs - nextElapsedSeconds * 1000;
    const adjustedProgress = serverProgress.completed
      ? serverProgress
      : {
          ...serverProgress,
          elapsed_seconds: nextElapsedSeconds,
        };
    const nextProgress =
      replaceEntries || !currentProgress
        ? adjustedProgress
        : {
            ...adjustedProgress,
            guesses: currentProgress.guesses,
            correctness: currentProgress.correctness,
          };
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    if (!serverProgress.completed) {
      startedAt.current = Date.now() - nextElapsedRemainderMs;
    }
  }

  function currentElapsedSeconds() {
    return Math.floor(currentElapsedMilliseconds() / 1000);
  }

  function currentElapsedMilliseconds() {
    const currentProgress = progressRef.current;
    if (!currentProgress) {
      return 0;
    }
    if (currentProgress.completed_seconds !== null) {
      return currentProgress.completed_seconds * 1000;
    }
    return currentProgress.elapsed_seconds * 1000 + Date.now() - startedAt.current;
  }

  function showCompletionNotice(elapsedSeconds: number) {
    setCompletionNotice({ elapsedSeconds });
  }

  function showToast(tone: Toast["tone"], title: string, message: string) {
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
    }
    setToast({ id: Date.now(), tone, title, message });
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 4200);
  }

  return (
    <main className={`app-shell ${view === "crossword" ? "crossword-shell" : ""}`}>
      <header className="topbar">
        {view === "crossword" ? (
          <>
            <div className="desktop-masthead">
              <div>
                <h1>
                  {displayPuzzleTitle(selectedGame?.key, metadata?.title)}
                  <span>{formatLongDate(metadata?.publication_date ?? activeDate)}</span>
                </h1>
                <p>{formatByline(metadata?.constructors, selectedGame?.key)}</p>
              </div>
            </div>
            <div className="mobile-playbar">
              <button className="toolbar-button" onClick={() => setView("puzzles")} aria-label="Puzzle menu">
                <ChevronDown size={38} />
              </button>
              <span className="toolbar-timer">
                {formatElapsed(elapsedSeconds)}
              </span>
              <div className="toolbar-actions">
                <button className="toolbar-button blue" aria-label="Clue list">
                  <List size={34} />
                </button>
                <button className="toolbar-button blue" aria-label="Rebus">
                  <PenLine size={34} />
                </button>
                <button className="toolbar-button blue" aria-label="Puzzle help">
                  <LifeBuoy size={34} />
                </button>
                <button className="toolbar-button blue" aria-label="Info">
                  <span className="info-glyph">i</span>
                </button>
                <button className="toolbar-button blue" aria-label="Settings">
                  <Settings size={36} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <button className="icon-button" onClick={() => setView("games")} aria-label="Games">
              <Home size={20} />
            </button>
            <div>
              <h1>{selectedGame?.title ?? "NYT Games"}</h1>
              <p>Browser edition</p>
            </div>
          </>
        )}
      </header>

      {view === "crossword" && (
        <div className="desktop-timerbar">
          <div className="toolbar-cluster left">
            <button className="desktop-back" onClick={() => setView("puzzles")}>
              <ArrowLeft size={18} />
              Back
            </button>
            <button className="desktop-tool" aria-label="Settings">
              <Settings size={21} />
            </button>
          </div>
          <div className="toolbar-cluster center">
            <span>{formatElapsed(elapsedSeconds)}</span>
            <Pause size={15} />
          </div>
          <div className="toolbar-cluster right">
            <button onClick={toggleDirection}>Rebus</button>
            <button onClick={clearPuzzle}>Clear</button>
            <button onClick={revealPuzzle}>Reveal</button>
            <button onClick={checkPuzzle}>Check</button>
            <button className="desktop-tool" aria-label="Help">
              <CircleHelp size={24} />
            </button>
            <button className="desktop-tool" aria-label="Write">
              <PenLine size={20} />
            </button>
          </div>
        </div>
      )}

      {view === "games" && (
        <section className="game-grid">
          {games.map((game) => (
            <button
              className={`game-card ${game.implemented ? "" : "disabled"}`}
              key={game.key}
              onClick={() => openGame(game)}
            >
              <Grid3X3 size={26} />
              <span>{game.title}</span>
              <small>{game.implemented ? "Play" : "Coming next"}</small>
            </button>
          ))}
        </section>
      )}

      {view === "puzzles" && selectedGame && (
        <section className="puzzle-menu">
          <div className="section-toolbar">
            <button className="ghost-button" onClick={() => setView("games")}>
              <ArrowLeft size={18} />
              Games
            </button>
            <div className="pager">
              <button
                className="icon-button"
                disabled={puzzlePage <= 1}
                onClick={() => setPuzzlePage((page) => Math.max(1, page - 1))}
                aria-label="Previous page"
              >
                <ChevronLeft size={20} />
              </button>
              <span>
                {puzzlePage} / {pageCount}
              </span>
              <button
                className="icon-button"
                disabled={puzzlePage >= pageCount}
                onClick={() => setPuzzlePage((page) => Math.min(pageCount, page + 1))}
                aria-label="Next page"
              >
                <ChevronRight size={20} />
              </button>
            </div>
          </div>
          <div className="date-list" aria-busy={loading}>
            {puzzles.map((item) => (
              <button className="date-row" key={item.date} onClick={() => openPuzzle(item.date)}>
                <span>{item.date}</span>
                <small className={item.status}>{item.status_label}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {view === "crossword" && puzzle && progress && (
        <section className="play-layout">
          <div className="board-column">
            <div className="current-clue">
              <button aria-label="Previous clue" onClick={selectPreviousClue}>
                <ChevronLeft size={30} />
              </button>
              <strong>{currentClue ? `${currentClue.label}${directionInitial(currentClue.direction)}` : ""}</strong>
              <span>{currentClue?.text}</span>
              <button aria-label="Next clue" onClick={selectNextClue}>
                <ChevronRight size={30} />
              </button>
            </div>
            <div className="board-wrap">
              <div
                className="board"
                style={{
                  gridTemplateColumns: `repeat(${puzzle.width}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${puzzle.height}, minmax(0, 1fr))`,
                  ["--cell-label-size" as string]: puzzle.width > 10 ? "0.68rem" : "1.75rem",
                  ["--cell-letter-size" as string]: puzzle.width > 10 ? "1.45rem" : "3.8rem"
                }}
              >
                {puzzle.cells.map((cell) => (
                  <button
                    className={[
                      "cell",
                      cell.is_block ? "block" : "",
                      activeCells.has(cell.index) ? "in-word" : "",
                      selectedIndex === cell.index ? "selected" : "",
                      progress.correctness[cell.index] === true ? "correct" : "",
                      progress.correctness[cell.index] === false ? "incorrect" : ""
                    ].join(" ")}
                    key={cell.index}
                    disabled={cell.is_block}
                    onClick={() => {
                      if (!cell.is_block) {
                        if (selectedIndex === cell.index) {
                          toggleDirection();
                        }
                        setSelectedIndex(cell.index);
                      }
                    }}
                    aria-label={cell.is_block ? "Block" : `Cell ${cell.label || cell.index + 1}`}
                  >
                    {!cell.is_block && (
                      <>
                        <span className="cell-label">{cell.label}</span>
                        <span className="cell-guess">{progress.guesses[cell.index]}</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <aside className="clue-pane">
            <div className="actions">
              <button onClick={checkPuzzle}>
                <Check size={18} />
                Check
              </button>
              <button onClick={revealPuzzle}>
                <Eye size={18} />
                Reveal
              </button>
              <button onClick={clearPuzzle}>
                <RotateCcw size={18} />
                Clear
              </button>
            </div>
            <div className="clue-lists">
              {(["Across", "Down"] as Direction[]).map((clueDirection) => (
                <div className="clue-list" key={clueDirection}>
                  <h2>{clueDirection}</h2>
                  {puzzle.clues
                    .filter((clue) => clue.direction === clueDirection)
                    .map((clue) => (
                      <button
                        className={currentClue?.index === clue.index ? "active" : ""}
                        key={clue.index}
                        onClick={() => {
                          setDirection(clue.direction);
                          setSelectedIndex(clue.cells[0]);
                        }}
                      >
                        <b>{clue.label}.</b> {clue.text}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          </aside>

          <div className="mobile-keyboard">
            <div className="key-row">
              {"QWERTYUIOP".split("").map((letter) => (
                <button key={letter} onClick={() => enterLetter(letter)}>
                  {letter}
                </button>
              ))}
            </div>
            <div className="key-row middle-row">
              {"ASDFGHJKL".split("").map((letter) => (
                <button key={letter} onClick={() => enterLetter(letter)}>
                  {letter}
                </button>
              ))}
            </div>
            <div className="key-row utility-row">
              <button>More</button>
              {"ZXCVBNM".split("").map((letter) => (
                <button key={letter} onClick={() => enterLetter(letter)}>
                  {letter}
                </button>
              ))}
              <button onClick={eraseLetter}>
                <Eraser size={18} />
              </button>
            </div>
            <div className="key-row command-row">
              <button>Rebus</button>
              <button onClick={toggleDirection}>
                <PenLine size={22} />
              </button>
            </div>
          </div>
        </section>
      )}

      {toast && (
        <div className={`toast ${toast.tone}`} role="status" aria-live="polite">
          <strong>{toast.title}</strong>
          <span>{toast.message}</span>
        </div>
      )}

      {completionNotice && (
        <div className="completion-backdrop" role="dialog" aria-modal="true" aria-labelledby="completion-title">
          <div className="completion-dialog">
            <strong id="completion-title">Congratulations</strong>
            <p>You finished a puzzle in</p>
            <span className="completion-time">{formatElapsed(completionNotice.elapsedSeconds)}</span>
            <button
              onClick={() => {
                setCompletionNotice(null);
                setView("puzzles");
              }}
            >
              Back to menu
            </button>
          </div>
        </div>
      )}

      {view !== "crossword" && <footer className="status-bar">{status || "Ready"}</footer>}
    </main>
  );
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json() as Promise<T>;
}

function clueForCell(puzzle: Puzzle, cellIndex: number, direction: Direction) {
  const cell = puzzle.cells[cellIndex];
  const clueId = cell.clue_ids.find((id) => puzzle.clues[id]?.direction === direction);
  return clueId === undefined ? null : puzzle.clues[clueId];
}

function otherDirection(direction: Direction): Direction {
  return direction === "Across" ? "Down" : "Across";
}

function nextEntryTarget(
  puzzle: Puzzle,
  selectedIndex: number,
  direction: Direction,
  correctness: Array<boolean | null>
) {
  const clue = clueForCell(puzzle, selectedIndex, direction) ?? clueForCell(puzzle, selectedIndex, otherDirection(direction));
  if (!clue) {
    return { direction, index: selectedIndex };
  }
  const ids = puzzle.clues.filter((item) => item.direction === clue.direction).map((item) => item.index);
  const currentPos = ids.indexOf(clue.index);
  const otherIds = puzzle.clues.filter((item) => item.direction !== clue.direction).map((item) => item.index);
  const ordered = [...ids.slice(currentPos), ...otherIds, ...ids.slice(0, currentPos)];
  const targets = ordered.flatMap((id) => puzzle.clues[id].cells.map((index) => ({ direction: puzzle.clues[id].direction, index })));
  const start = targets.findIndex((item) => item.index === selectedIndex && item.direction === clue.direction);
  for (let offset = 1; offset < targets.length; offset += 1) {
    const candidate = targets[(start + offset) % targets.length];
    if (correctness[candidate.index] !== true) {
      return candidate;
    }
  }
  return { direction, index: selectedIndex };
}

function previousCellInClue(puzzle: Puzzle, selectedIndex: number, direction: Direction) {
  const clue = clueForCell(puzzle, selectedIndex, direction);
  if (!clue) {
    return null;
  }
  const position = clue.cells.indexOf(selectedIndex);
  return position > 0 ? clue.cells[position - 1] : null;
}

function isFilled(puzzle: Puzzle, guesses: string[]) {
  return puzzle.cells.every((cell) => cell.is_block || Boolean(guesses[cell.index]));
}

function formatElapsed(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${minutes}:${String(secs).padStart(2, "0")}`;
}

function directionInitial(direction: Direction) {
  return direction === "Across" ? "A" : "D";
}

function displayPuzzleTitle(puzzleType: string | undefined, fallback: string | undefined) {
  if (puzzleType === "mini") {
    return "The Mini";
  }
  if (puzzleType === "midi") {
    return "The Midi";
  }
  if (puzzleType === "crossword") {
    return "The Crossword";
  }
  return fallback ?? "Crossword";
}

function formatByline(constructors: string[] | undefined, puzzleType: string | undefined) {
  if (!constructors?.length) {
    return "";
  }
  if (puzzleType === "mini") {
    return `By ${constructors.join(", ")}  •  Edited by Joel Fagliano`;
  }
  return `By ${constructors.join(", ")}`;
}

function formatLongDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
  }).format(parsed);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
