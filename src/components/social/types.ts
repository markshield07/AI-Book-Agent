export interface PostView {
  mediaState?:string;
  id: string;
  date: string;
  time: string;
  platform: "tiktok" | "facebook";
  goal: "reviews" | "sales" | "followers";
  kind: string;
  headline: string;
  caption: string;
  beats: string[];
  quote: string;
  quoteChapter: string;
  ideaId: string;
  imageId: string;
  status: "draft" | "approved" | "rejected" | "posted";
  edited: boolean;
  source: string;
  boostIdea: number;
  boostStatus: string;
  boostAmount: number;
  bufferPostId: string;
  bufferMode: string;
  fbPostId: string;
  bufferError: string;
  postUrl: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  clicks: number | null;
}

export interface StyleImageView {
  id: string;
  url: string;
  filename: string;
  description: string;
}
