import type {
  ContributionsCollection,
  IssueNode,
  MergedPullRequestNode,
  Repository,
} from "./schema";
import type { RepoActivity } from "./index";

export function createRepoActivity(
  repository: Repository,
  initialActivity: Date = new Date(0),
): RepoActivity {
  return {
    name: repository.name,
    owner: repository.owner.login,
    description: repository.description ?? "",
    url: repository.url,
    primaryLanguage: repository.primaryLanguage
      ? {
          name: repository.primaryLanguage.name,
          color: repository.primaryLanguage.color ?? "",
        }
      : null,
    stargazerCount: repository.stargazerCount,
    lastActivity: initialActivity,
    activitySummary: {
      prCount: 0,
      reviewCount: 0,
      issueCount: 0,
      mergeCount: 0,
      hasMergedPRs: false,
    },
    createdAt: new Date(repository.createdAt),
    pullRequestIds: [],
    issueIds: [],
  };
}

function getOrCreateRepo(
  repoMap: Map<string, RepoActivity>,
  repository: Repository,
  initialActivity?: Date,
): RepoActivity {
  const repoKey = `${repository.owner.login}/${repository.name}`;

  const existing = repoMap.get(repoKey);
  if (existing) return existing;

  const created = createRepoActivity(repository, initialActivity);
  repoMap.set(repoKey, created);
  return created;
}

// Issue counts come from the search below rather than from
// `issueContributionsByRepository`, which supplies only the authored issues a
// repository lists.
export type AggregatedContributions = Pick<
  ContributionsCollection,
  | "commitContributionsByRepository"
  | "pullRequestContributionsByRepository"
  | "pullRequestReviewContributionsByRepository"
  | "issueContributionsByRepository"
  | "repositoryContributions"
>;

export function aggregateActivityByRepository(
  contributions: AggregatedContributions,
  issueNodes: IssueNode[] = [],
  mergedPRNodes: MergedPullRequestNode[] = [],
  username?: string,
): RepoActivity[] {
  const repoMap = new Map<string, RepoActivity>();

  for (const repoContrib of contributions.commitContributionsByRepository) {
    if (repoContrib.repository.isFork) continue;

    if (repoContrib.contributions.totalCount === 0) continue;

    let lastCommitDate = new Date(0);
    for (const node of repoContrib.contributions.nodes) {
      const nodeDate = new Date(node.occurredAt);
      if (nodeDate > lastCommitDate) {
        lastCommitDate = nodeDate;
      }
    }

    const repo = getOrCreateRepo(
      repoMap,
      repoContrib.repository,
      lastCommitDate,
    );

    if (lastCommitDate > repo.lastActivity) {
      repo.lastActivity = lastCommitDate;
    }
  }

  for (const repoContrib of contributions.pullRequestContributionsByRepository) {
    if (repoContrib.repository.isFork) continue;

    const { nodes } = repoContrib.contributions;
    if (nodes.length === 0) continue;

    const repo = getOrCreateRepo(repoMap, repoContrib.repository);
    repo.activitySummary.prCount += Math.max(
      repoContrib.contributions.totalCount,
      nodes.length,
    );
    repo.pullRequestIds.push(...nodes.map((contrib) => contrib.pullRequest.id));

    if (nodes.some((contrib) => contrib.pullRequest.merged)) {
      repo.activitySummary.hasMergedPRs = true;
    }

    for (const contrib of nodes) {
      const contributionDate = new Date(
        contrib.pullRequest.merged && contrib.pullRequest.mergedAt !== null
          ? contrib.pullRequest.mergedAt
          : contrib.occurredAt,
      );
      if (contributionDate > repo.lastActivity) {
        repo.lastActivity = contributionDate;
      }
    }
  }

  for (const repoContrib of contributions.pullRequestReviewContributionsByRepository) {
    if (repoContrib.repository.isFork) continue;

    const validReviews = repoContrib.contributions.nodes.filter(
      (contrib) =>
        contrib.pullRequest.author?.login !== username &&
        contrib.pullRequest.author?.__typename !== "Bot",
    );

    if (validReviews.length === 0) continue;

    const repo = getOrCreateRepo(repoMap, repoContrib.repository);
    repo.activitySummary.reviewCount += validReviews.length;

    for (const contrib of validReviews) {
      const contributionDate = new Date(contrib.occurredAt);
      if (contributionDate > repo.lastActivity) {
        repo.lastActivity = contributionDate;
      }
    }
  }

  for (const contribution of contributions.repositoryContributions.nodes) {
    if (contribution.repository.isFork) continue;

    const contributionDate = new Date(contribution.occurredAt);
    getOrCreateRepo(repoMap, contribution.repository, contributionDate);
  }

  for (const node of issueNodes) {
    const issueDate = new Date(node.createdAt);

    if (node.repository.isFork) continue;

    const repo = getOrCreateRepo(repoMap, node.repository, issueDate);
    repo.activitySummary.issueCount++;

    if (issueDate > repo.lastActivity) {
      repo.lastActivity = issueDate;
    }
  }

  // An authored issue joins a repository the search already found rather than
  // adding one: the search covers every issue this one could be, and a
  // repository created here would carry no counts and pass as commits-only.
  for (const repoContrib of contributions.issueContributionsByRepository) {
    const { owner, name } = repoContrib.repository;
    const repo = repoMap.get(`${owner.login}/${name}`);
    repo?.issueIds.push(
      ...repoContrib.contributions.nodes.map((contrib) => contrib.issue.id),
    );
  }

  if (username !== undefined && username !== "") {
    for (const node of mergedPRNodes) {
      if (!node.merged || node.mergedBy?.login !== username) continue;

      if (node.author?.login === username) continue;

      if (node.repository.isFork) continue;

      if (node.repository.owner.login !== username) continue;

      const prDate = new Date(node.createdAt);
      const repo = getOrCreateRepo(repoMap, node.repository, prDate);
      repo.activitySummary.mergeCount++;
      repo.activitySummary.hasMergedPRs = true;

      if (prDate > repo.lastActivity) {
        repo.lastActivity = prDate;
      }
    }
  }

  return [...repoMap.values()]
    .filter((repo) => {
      const hasOnlyCommits =
        repo.activitySummary.prCount === 0 &&
        repo.activitySummary.reviewCount === 0 &&
        repo.activitySummary.mergeCount === 0 &&
        repo.activitySummary.issueCount === 0;
      if (hasOnlyCommits) {
        return true;
      }

      if (
        repo.activitySummary.prCount === 0 &&
        repo.activitySummary.reviewCount === 0 &&
        repo.activitySummary.mergeCount === 0
      ) {
        return false;
      }

      if (
        repo.activitySummary.prCount > 0 &&
        !repo.activitySummary.hasMergedPRs &&
        repo.activitySummary.reviewCount === 0 &&
        repo.activitySummary.mergeCount === 0
      ) {
        return false;
      }

      return (
        repo.activitySummary.hasMergedPRs ||
        repo.activitySummary.reviewCount > 0 ||
        repo.activitySummary.mergeCount > 0
      );
    })
    .toSorted((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
}
