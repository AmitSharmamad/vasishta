"use client";

// How each catalog entry draws: the shadcn package's own implementations
// for its definitions, the chat's own components for the rest — the two
// charts, the embedded frames, and the file cards that open the side viewer.
import { defineRegistry } from "@json-render/react";
import { shadcnComponents } from "@json-render/shadcn";
import { catalog } from "./catalog";
import {
  GoogleCalendarEmbed,
  GoogleDocEmbed,
  GoogleDriveEmbed,
  GoogleMapEmbed,
  GoogleSheetEmbed,
  GoogleSlidesEmbed,
  SpotifyEmbed,
  VimeoEmbed,
  YouTubeEmbed,
} from "./embeds";
import { AudioFile, ExcalidrawFile, HtmlFile, ImageFile, PdfFile, SpreadsheetFile, TextFile, VideoFile } from "./files";
import { BarGraph, LineGraph } from "./graphs";

export const { registry } = defineRegistry(catalog, {
  components: {
    Card: shadcnComponents.Card,
    Stack: shadcnComponents.Stack,
    Grid: shadcnComponents.Grid,
    Separator: shadcnComponents.Separator,
    Tabs: shadcnComponents.Tabs,
    Accordion: shadcnComponents.Accordion,
    Collapsible: shadcnComponents.Collapsible,
    Tooltip: shadcnComponents.Tooltip,
    Popover: shadcnComponents.Popover,
    Heading: shadcnComponents.Heading,
    Text: shadcnComponents.Text,
    Avatar: shadcnComponents.Avatar,
    Badge: shadcnComponents.Badge,
    Alert: shadcnComponents.Alert,
    Carousel: shadcnComponents.Carousel,
    Table: shadcnComponents.Table,
    Progress: shadcnComponents.Progress,
    Link: shadcnComponents.Link,
    BarGraph: ({ props }) => <BarGraph title={props.title} data={props.data} />,
    LineGraph: ({ props }) => <LineGraph title={props.title} data={props.data} />,
    YouTube: ({ props }) => <YouTubeEmbed url={props.url} title={props.title} start={props.start} />,
    Vimeo: ({ props }) => <VimeoEmbed url={props.url} title={props.title} />,
    Spotify: ({ props }) => <SpotifyEmbed url={props.url} title={props.title} />,
    GoogleMap: ({ props }) => <GoogleMapEmbed {...props} />,
    GoogleCalendar: ({ props }) => <GoogleCalendarEmbed {...props} />,
    GoogleDoc: ({ props }) => <GoogleDocEmbed url={props.url} title={props.title} />,
    GoogleSheet: ({ props }) => <GoogleSheetEmbed url={props.url} title={props.title} />,
    GoogleSlides: ({ props }) => <GoogleSlidesEmbed url={props.url} title={props.title} />,
    GoogleDrive: ({ props }) => <GoogleDriveEmbed url={props.url} title={props.title} />,
    Pdf: ({ props }) => <PdfFile {...props} />,
    Spreadsheet: ({ props }) => <SpreadsheetFile {...props} />,
    Image: ({ props }) => <ImageFile {...props} />,
    TextFile: ({ props }) => <TextFile {...props} />,
    Html: ({ props }) => <HtmlFile {...props} />,
    Excalidraw: ({ props }) => <ExcalidrawFile {...props} />,
    Audio: ({ props }) => <AudioFile {...props} />,
    Video: ({ props }) => <VideoFile {...props} />,
  },
});
