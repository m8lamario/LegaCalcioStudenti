import type { CupBlogPost } from "@/data/cupBlog";
import type { LocalCompetition } from "@/data/homeData";
import type {
  CompetitionContacts,
  CupBlockKey,
  PostBodyBlock,
  StandingsRules,
} from "@/db/schema";
import type { StandingRow } from "@/lib/standings";
import type { CardRow, ScorerRow, TeamAttackDefense } from "@/lib/match-stats";
import type { TicketPhase } from "@/lib/pass/pricing";
import type { FormResult } from "@/lib/team-form";

export type CupTeamRef = {
  id: string;
  slug: string;
  name: string;
  logo: string | null;
  schoolSlug: string | null;
  schoolName: string | null;
};

export type CupStandingRow = StandingRow & {
  teamSlug: string | null;
  teamLogo: string | null;
  form: FormResult[];
};

export type CupMatchView = {
  id: string;
  competitionSlug: string;
  roundLabel: string | null;
  roundNumber: number | null;
  dateLabel: string | null;
  kickoffAt: string | null;
  status: "scheduled" | "live" | "finished" | "postponed";
  homeTeam: CupTeamRef | null;
  awayTeam: CupTeamRef | null;
  homeScore: number | null;
  awayScore: number | null;
  venueName: string | null;
  venueMapsUrl: string | null;
  groupId: string | null;
  groupSlug: string | null;
  groupName: string | null;
  phaseId: string | null;
  phaseName: string | null;
  phaseKind: "group" | "knockout" | null;
};

export type CupGroupStandings = {
  groupId: string;
  groupSlug: string;
  groupName: string;
  rows: CupStandingRow[];
};

export type CupKnockoutRound = {
  label: string;
  matches: CupMatchView[];
};

export type CupTeamListItem = CupTeamRef & {
  groupId: string | null;
  groupSlug: string | null;
  groupName: string | null;
  standing: { rank: number; points: number; played: number } | null;
  nextMatch: CupMatchView | null;
  lastMatch: CupMatchView | null;
};

export type CupSchoolCard = {
  slug: string;
  name: string;
  logo: string | null;
};

export type CupStaffMember = {
  id: string;
  name: string;
  role: string;
  photo: string | null;
};

export type CupVenueInfo = {
  id: string;
  name: string;
  address: string | null;
  mapsUrl: string | null;
};

export type CupPhaseInfo = {
  name: string;
  kind: "group" | "knockout";
  startsOn: string | null;
  endsOn: string | null;
};

export type CupRegulationsData = {
  competition: CupCompetition;
  body: PostBodyBlock[];
  halfMinutes: number;
  extraHalfMinutes: number;
  extraTime: boolean;
  penalties: boolean;
  rules: StandingsRules;
  phases: CupPhaseInfo[];
};

export type CupTicketDay = {
  id: string;
  day: string;
  phase: TicketPhase;
  priceCents: number;
  label: string | null;
};

export type CupPassOffer = {
  active: boolean;
  priceCents: number;
  saleEndsOn: string | null;
  capPriceCents: number | null;
};

export type CupPassPageData = {
  competition: CupCompetition;
  offer: CupPassOffer | null;
  days: CupTicketDay[];
};

export type CupMvp = {
  roundLabel: string;
  name: string;
  note: string | null;
};

export type CupCompetition = LocalCompetition & {
  dbId: string;
  season: string | null;
  ticketsUrl: string | null;
  ticketsActive: boolean;
  regulationsUrl: string | null;
  contacts: CompetitionContacts | null;
  social: Record<string, string>;
  standingsRules: StandingsRules | null;
  /** La lega ha un pass attivo o almeno una giornata a listino. */
  passPage: boolean;
};

export type CupPageData = {
  competition: CupCompetition;
  visibleBlocks: Record<CupBlockKey, boolean>;
  liveMatches: CupMatchView[];
  nextMatch: CupMatchView | null;
  lastResults: CupMatchView[];
  upcoming: CupMatchView[];
  standings: CupGroupStandings[];
  scorers: ScorerRow[];
  mvp: CupMvp | null;
  posts: CupBlogPost[];
  schools: CupSchoolCard[];
  venues: CupVenueInfo[];
  phases: CupPhaseInfo[];
};

export type CupTeamPageData = {
  competition: CupCompetition;
  team: CupTeamRef & { groupName: string | null };
  standing: CupStandingRow | null;
  players: {
    id: string;
    name: string;
    number: number | null;
    position: string | null;
  }[];
  matches: CupMatchView[];
  nextMatch: CupMatchView | null;
  scorers: ScorerRow[];
  cards: CardRow[];
};

export type CupStatsData = {
  competition: CupCompetition;
  scorers: (ScorerRow & { teamName: string | null })[];
  cards: (CardRow & { teamName: string | null })[];
  attack: TeamAttackDefense[];
  defense: TeamAttackDefense[];
};

export type MatchEventView = {
  id: string;
  type: "goal" | "yellow_card" | "red_card" | "substitution" | "note";
  minute: number | null;
  note: string | null;
  teamId: string | null;
  playerName: string;
  goalKind?: "regular" | "penalty" | "own_goal" | null;
  shootout?: boolean;
};

export type MatchPageData = {
  match: CupMatchView;
  competition: CupCompetition;
  events: MatchEventView[];
};

export type SchoolPageData = {
  slug: string;
  name: string;
  cityName: string | null;
  teams: {
    id: string;
    slug: string;
    name: string;
    logo: string | null;
    competitionSlug: string;
    competitionName: string;
  }[];
};
