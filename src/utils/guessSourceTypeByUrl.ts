import { Source } from "../literals";
import { isIMDBUrl } from "./imdb";

export function guessSourceTypeByUrl(url: string) {
    const parsed = URL.parse(url);
    return parsed && isIMDBUrl(parsed) ? Source.IMDB : Source.Unknown;
}
