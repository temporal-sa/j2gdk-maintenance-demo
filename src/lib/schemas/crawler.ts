import { z } from 'zod';

export const crawlerWorkflowInputSchema = z.object({
  startUrl: z.string().url(),
  maxLinks: z.coerce.number().int().positive().max(50).default(10),
  sameDomainOnly: z.boolean().default(true),
  requestTimeoutMs: z.coerce.number().int().positive().max(30_000).default(5_000),
});

export const parseLinksActivityInputSchema = z.object({
  url: z.string().url(),
  rootDomain: z.string().min(1),
  sameDomainOnly: z.boolean().default(true),
  requestTimeoutMs: z.coerce.number().int().positive().max(30_000).default(5_000),
});

export const parseLinksActivityOutputSchema = z.object({
  url: z.string().url(),
  links: z.array(z.string().url()),
});

export const crawlerWorkflowOutputSchema = z.object({
  totalLinksCrawled: z.number().int().nonnegative(),
  linksDiscovered: z.array(z.string().url()),
  domainsDiscovered: z.array(z.string()),
});

export type CrawlerWorkflowInput = z.input<typeof crawlerWorkflowInputSchema>;
export type ParseLinksActivityInput = z.input<typeof parseLinksActivityInputSchema>;
export type ParseLinksActivityOutput = z.output<typeof parseLinksActivityOutputSchema>;
export type CrawlerWorkflowOutput = z.output<typeof crawlerWorkflowOutputSchema>;
