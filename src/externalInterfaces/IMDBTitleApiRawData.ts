// IMDb can return a null connection or a deleted item alongside valid credits and images.
export interface IMDBConnection<T> {
    edges?: ({ node?: T | null } | null)[] | null;
}

interface Text {
    text: string;
}

interface Person {
    id?: string;
    nameText?: Text;
}

interface Credit {
    category?: Text;
    name?: Person | null;
}

interface CastCredit extends Credit {
    characters?: ({ name?: string } | null)[];
    episodeCredits?: {
        total?: number;
        yearRange?: {
            year?: number;
            endYear?: number;
        };
    };
    name?:
        | (Person & {
              akas?: IMDBConnection<Text> | null;
              primaryImage?: { url?: string };
          })
        | null;
}

interface ReleaseDate {
    country?: Text;
    day?: number | null;
    month?: number | null;
    year?: number | null;
}

interface Money {
    amount?: number;
    currency?: string;
}

interface Image {
    caption?: { plainText: string };
    height?: number;
    id: string;
    names?: (Person | null)[];
    type?: string;
    url?: string;
    width?: number;
}

interface QuoteLine {
    characters?: ({
        character?: string;
        name?: Person;
    } | null)[];
    stageDirection?: string | null;
    text?: string | null;
}

export interface IMDBTitleApiRawData {
    akas?: IMDBConnection<Text & { attributes?: (Text | null)[] | null; country?: Text }> | null;
    awardNominations?: IMDBConnection<{
        award?: {
            category?: Text;
            event?: Text;
            eventEditionId?: string;
            text?: string;
            year?: number;
        };
        isWinner?: boolean;
    }>;
    casts?: IMDBConnection<CastCredit> | null;
    certificate?: { rating?: string };
    companyCredits?: IMDBConnection<{
        category?: Text;
        company?: { companyText?: Text };
    }>;
    countriesOfOrigin?: { countries?: (Text | null)[] };
    directors?: IMDBConnection<Credit> | null;
    genres?: { genres?: (Text | null)[] };
    goofs?: IMDBConnection<{
        category?: Text;
        isSpoiler?: boolean;
        text?: { plainText: string };
    }>;
    id: string;
    keywords?: IMDBConnection<Text> | null;
    lifetimeGross?: { total?: Money };
    metacritic?: {
        metascore?: {
            reviewCount?: number;
            score?: number;
        };
    };
    openingWeekendGross?: {
        gross?: { total?: Money };
        weekendEndDate?: string;
    };
    originalTitleText?: Text;
    plot?: { plotText?: { plainText: string } };
    posterImages?: IMDBConnection<Image>;
    prestigiousAwardSummary?: {
        award?: {
            event?: Text;
            text?: string;
        };
        nominations?: number;
        wins?: number;
    };
    primaryImage?: Image;
    producers?: IMDBConnection<Credit> | null;
    productionBudget?: { budget?: Money };
    quotes?: IMDBConnection<{
        isSpoiler?: boolean;
        lines?: (QuoteLine | null)[] | null;
    }> | null;
    rankedLifetimeGross?: { total?: Money };
    ratingsSummary?: {
        aggregateRating?: number;
        voteCount?: number;
    };
    releaseDate?: ReleaseDate | null;
    releaseDates?: IMDBConnection<ReleaseDate> | null;
    releaseYear?: {
        endYear?: number | null;
        year?: number;
    };
    runtime?: {
        displayableProperty?: { value?: { plainText: string } };
        seconds?: number;
    };
    series?: {
        displayableEpisodeNumber?: {
            displayableSeason?: Text | null;
            episodeNumber?: Text | null;
        } | null;
        series?: { id?: string; titleText?: Text } | null;
    } | null;
    spokenLanguages?: { spokenLanguages?: (Text | null)[] };
    stillFrameImages?: IMDBConnection<Image>;
    taglines?: IMDBConnection<Text>;
    titleText?: Text | null;
    titleType?: {
        id?: string;
        isEpisode?: boolean;
        isSeries?: boolean;
    };
    writers?: IMDBConnection<Credit> | null;
}
