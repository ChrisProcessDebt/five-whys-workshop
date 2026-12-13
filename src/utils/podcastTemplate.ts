import type { ProcessDoc } from "../types/process";
import { generateId } from "./dates";

export function createPodcastDeliveryTemplate(ownerName: string): ProcessDoc {
  const now = new Date().toISOString();
  const sRecord = "stream_record";
  const sAudio = "stream_audio";
  const sBlog = "stream_blog";
  const sSocial = "stream_social";
  const sBackfill = "stream_backfill";
  const sViral = "stream_viral_loopback";

  return {
    id: generateId("proc"),
    name: "Podcast Delivery Process",
    description:
      "End-to-end podcast recording, production handoff (Blog, Audio via rss.com, Social Clips via Postiz), Launch Day sync, link backfill, and T+7 viral clip embed.",
    ownerName: ownerName || "Chris",
    cadence: "Every Tuesday",
    schedule: {
      frequency: "weekly",
      interval: 1,
      dayOfWeek: 2,
    },
    status: "Active",
    createdAt: now,
    updatedAt: now,
    linkedWorkshopId: null,
    streams: [
      {
        id: sRecord,
        name: "1. Record & Handoff",
        color: "sky",
        ownerName: `${ownerName || "Chris"} & Toby`,
        tool: "Recording Studio",
        dayOffset: -5,
        dependsOnStreamId: null,
        requiresApproval: false,
        tasks: [
          {
            id: "t_rec_1",
            title: "Record podcast episode with Toby",
            ownerName: `${ownerName || "Chris"} & Toby`,
            tool: "Studio",
            dayOffset: -5,
            requiresApproval: false,
          },
          {
            id: "t_rec_2",
            title: "Deliver raw audio/video files to Enrique for production",
            ownerName: ownerName || "Chris",
            tool: "Shared Drive",
            dayOffset: -4,
            requiresApproval: false,
          },
        ],
      },
      {
        id: sAudio,
        name: "2A. Podcast Audio Stream",
        color: "indigo",
        ownerName: "Enrique",
        tool: "rss.com",
        dayOffset: 0,
        dependsOnStreamId: sRecord,
        requiresApproval: false,
        tasks: [
          {
            id: "t_aud_1",
            title: "Edit, clean, and master podcast audio",
            ownerName: "Enrique",
            tool: "Audio Editor",
            dayOffset: -2,
            requiresApproval: false,
          },
          {
            id: "t_aud_2",
            title: "Upload and publish episode via rss.com (Launch Day)",
            ownerName: "Enrique",
            tool: "rss.com",
            dayOffset: 0,
            requiresApproval: false,
          },
        ],
      },
      {
        id: sBlog,
        name: "2B. Blog Post Stream",
        color: "teal",
        ownerName: "Enrique",
        tool: "CMS / Blog",
        dayOffset: 0,
        dependsOnStreamId: sRecord,
        requiresApproval: true,
        tasks: [
          {
            id: "t_blg_1",
            title: "Draft episode blog post, show notes, and key takeaways",
            ownerName: "Enrique",
            tool: "Blog CMS",
            dayOffset: -2,
            requiresApproval: false,
          },
          {
            id: "t_blg_2",
            title: "Publish blog post on Launch Day (synced with podcast)",
            ownerName: "Enrique",
            tool: "Blog CMS",
            dayOffset: 0,
            requiresApproval: true,
          },
        ],
      },
      {
        id: sSocial,
        name: "2C. Social Clips Stream",
        color: "amber",
        ownerName: "Enrique",
        tool: "postiz.com",
        dayOffset: 5,
        dependsOnStreamId: sRecord,
        requiresApproval: false,
        tasks: [
          {
            id: "t_soc_1",
            title: "Cut short-form vertical clips for TikTok, YouTube & socials",
            ownerName: "Enrique",
            tool: "Video Editor",
            dayOffset: -1,
            requiresApproval: false,
          },
          {
            id: "t_soc_2",
            title: "Schedule and publish Launch Week clips via postiz.com",
            ownerName: "Enrique",
            tool: "postiz.com",
            dayOffset: 0,
            requiresApproval: false,
          },
        ],
      },
      {
        id: sBackfill,
        name: "3. Post-Launch Link Backfill",
        color: "sky",
        ownerName: ownerName || "Chris",
        tool: "Apple / Spotify / Postiz",
        dayOffset: 1,
        dependsOnStreamId: sAudio,
        requiresApproval: false,
        tasks: [
          {
            id: "t_bf_1",
            title: "Grab live Apple Podcasts, Spotify, and Blog Post URLs",
            ownerName: ownerName || "Chris",
            tool: "Apple & Spotify",
            dayOffset: 0,
            requiresApproval: false,
          },
          {
            id: "t_bf_2",
            title: "Backfill all Launch Week social posts with live episode links",
            ownerName: ownerName || "Chris",
            tool: "postiz.com",
            dayOffset: 1,
            requiresApproval: false,
          },
        ],
      },
      {
        id: sViral,
        name: "4. T+7 Viral Embed & Closeout",
        color: "emerald",
        ownerName: ownerName || "Chris",
        tool: "TikTok / YouTube / Blog",
        dayOffset: 7,
        dependsOnStreamId: sSocial,
        requiresApproval: false,
        tasks: [
          {
            id: "t_vir_1",
            title: "Identify most viral TikTok clip and most viral YouTube clip",
            ownerName: ownerName || "Chris",
            tool: "TikTok & YouTube",
            dayOffset: 7,
            requiresApproval: false,
          },
          {
            id: "t_vir_2",
            title: "Embed top TikTok + YouTube clips into the blog post (Episode Complete)",
            ownerName: ownerName || "Chris",
            tool: "Blog CMS",
            dayOffset: 7,
            requiresApproval: false,
          },
        ],
      },
    ],
  };
}
