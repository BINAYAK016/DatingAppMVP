import type { ImageSourcePropType } from "react-native";
import type { Person, State } from "./types";

// Only the synthetic catalog uses packaged images. Real profiles always use
// the authenticated media pipeline, even if a display name matches.
const catalog = new Map<string, [ImageSourcePropType, ImageSourcePropType]>([
  [
    "10000000-0000-4000-8000-000000000001",
    [
      require("../../assets/portraits/aarav.jpg"),
      require("../../assets/portraits/aarav-small.jpg"),
    ],
  ],
  [
    "10000000-0000-4000-8000-000000000002",
    [
      require("../../assets/portraits/anaya.jpg"),
      require("../../assets/portraits/anaya-small.jpg"),
    ],
  ],
  [
    "10000000-0000-4000-8000-000000000004",
    [
      require("../../assets/portraits/rohan.jpg"),
      require("../../assets/portraits/rohan-small.jpg"),
    ],
  ],
  [
    "10000000-0000-4000-8000-000000000005",
    [
      require("../../assets/portraits/nisha.jpg"),
      require("../../assets/portraits/nisha-small.jpg"),
    ],
  ],
  [
    "10000000-0000-4000-8000-000000000025",
    [
      require("../../assets/portraits/sora.jpg"),
      require("../../assets/portraits/sora-small.jpg"),
    ],
  ],
  [
    "10000000-0000-4000-8000-000000000027",
    [
      require("../../assets/portraits/tavi.jpg"),
      require("../../assets/portraits/tavi-small.jpg"),
    ],
  ],
]);
export const portraitFor = (id?: string, small = false) =>
  id ? catalog.get(id)?.[small ? 1 : 0] : undefined;
export const featured = (p: Pick<Person, "id">) => catalog.has(p.id);

export function projectDemo(state: State): State {
  if (!state.me.demo || !featured(state.me)) return state;
  return {
    ...state,
    matches: state.matches.filter(featured),
    discover: state.discover.filter(featured),
    stories: state.stories.filter((story) => featured(story.author)),
    feed: state.feed
      .filter((post) => featured(post.author))
      .map((post) => ({
        ...post,
        comments: post.comments.filter((c) => featured(c.author)),
      })),
  };
}
