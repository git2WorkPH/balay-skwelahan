import type { Actor } from '../domain.js';
import type { ResourceProvider } from './catalogue.js';
import { matches, rank } from './domain.js';
import type { Bookmark, BookmarkInput, ManualResource, Resource, ResourceEntry, ResourceQuery } from './domain.js';

export type ResourceTarget = { kind: 'lesson' | 'program'; id: string };
export type ResourceResult = 'saved' | 'not_found' | 'conflict';
type ResourceMeta = { resourceId: string; bookmark?: Bookmark; brokenLinkReportedAt?: string };
export interface ResourceStore {
  privateResources(actor: Actor): Promise<Resource[]>;
  privateResource(actor: Actor, id: string): Promise<Resource | undefined>;
  create(actor: Actor, resource: Resource): Promise<ResourceResult>;
  metadata(actor: Actor): Promise<ResourceMeta[]>;
  bookmark(actor: Actor, id: string, input: BookmarkInput): Promise<ResourceResult>;
  report(actor: Actor, id: string): Promise<ResourceResult>;
  links(actor: Actor, target: ResourceTarget): Promise<string[] | undefined>;
  attach(actor: Actor, target: ResourceTarget, resourceID: string): Promise<ResourceResult>;
  detach(actor: Actor, target: ResourceTarget, resourceID: string): Promise<ResourceResult>;
}

export class ResourceApplication {
  constructor(private readonly provider: ResourceProvider, private readonly store: ResourceStore) {}

  async list(actor: Actor, query: ResourceQuery, allowed?: Set<string>): Promise<ResourceEntry[]> {
    const [resources, metadata] = await Promise.all([this.store.privateResources(actor), this.store.metadata(actor)]);
    const lookup = new Map(metadata.map(({ resourceId, ...meta }) => [resourceId, meta]));
    return [...this.provider.list(), ...resources]
      .filter((resource) => (!allowed || allowed.has(resource.id)) && matches(resource, query))
      .filter((resource) => !query.saved || lookup.get(resource.id)?.bookmark?.favourite)
      .map((resource) => ({ resource, meta: lookup.get(resource.id), ...rank(resource, query) }))
      .sort((a, b) => b.score - a.score || a.resource.title.localeCompare(b.resource.title) || a.resource.id.localeCompare(b.resource.id))
      .map(({ resource, meta, reasons }) => ({ ...resource, ...meta, reasons }));
  }

  async create(actor: Actor, input: ManualResource): Promise<ResourceResult> {
    if (this.provider.list().some(({ id }) => id === input.id)) return 'conflict';
    return this.store.create(actor, { ...input, outcomes: [], licence: 'Unverified', status: 'unverified', accessibility: 'Unverified' });
  }

  private async visible(actor: Actor, id: string) {
    return this.provider.list().some((resource) => resource.id === id) || Boolean(await this.store.privateResource(actor, id));
  }

  async bookmark(actor: Actor, id: string, input: BookmarkInput): Promise<ResourceResult> {
    return await this.visible(actor, id) ? this.store.bookmark(actor, id, input) : 'not_found';
  }

  async report(actor: Actor, id: string): Promise<ResourceResult> {
    return await this.visible(actor, id) ? this.store.report(actor, id) : 'not_found';
  }

  async linked(actor: Actor, target: ResourceTarget) {
    const ids = await this.store.links(actor, target);
    return ids && this.list(actor, {}, new Set(ids));
  }

  async attach(actor: Actor, target: ResourceTarget, resourceID: string): Promise<ResourceResult> {
    return await this.visible(actor, resourceID) ? this.store.attach(actor, target, resourceID) : 'not_found';
  }

  detach(actor: Actor, target: ResourceTarget, resourceID: string): Promise<ResourceResult> {
    return this.store.detach(actor, target, resourceID);
  }
}
