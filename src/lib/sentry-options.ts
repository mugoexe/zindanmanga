import type { BrowserOptions, ErrorEvent } from "@sentry/nextjs";
import { maskText } from "./mask-text";

type DataCollection = NonNullable<BrowserOptions["dataCollection"]>;
type Nested = "graphQL" | "genAI" | "mcp";
type EveryOption = Required<Omit<DataCollection, Nested>> & {
  [Key in Nested]-?: Required<NonNullable<DataCollection[Key]>>;
};

// Varsayılanlar çerez, form içeriği ve yerel değişkenleri de gönderir. `satisfies`
// sayesinde paket yeni bir veri türü eklerse derleme durur, karar bize kalır.
const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies EveryOption;

/** Gönderilmeden önceki son süzgeç. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;
  if (event.request) {
    const { method, url } = event.request;
    event.request = { method, url: url && maskText(url) };
  }
  if (event.message) event.message = maskText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (!exception.value) continue;
    // Prisma iletisi sorgudaki değerleri içerir.
    exception.value = exception.type?.startsWith("Prisma")
      ? exception.type
      : maskText(exception.value);
  }
  return event;
}

export const sentryOptions = {
  dataCollection,
  maxBreadcrumbs: 0,
  beforeSend: scrubEvent,
};
