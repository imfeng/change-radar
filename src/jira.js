export const CHANGE_PROPERTY = 'change-radar.change';
export const DEPLOY_PROPERTY = 'change-radar.deployment';
export const CHANGE_LABEL = 'change-radar-change';
export const DEPLOY_LABEL = 'change-radar-deploy';
const FIELDS = ['summary', 'status', 'issuetype', 'priority', 'assignee', 'labels', 'issuelinks'];
const PAGE_SIZE = 50;
const PAGE_LIMIT = 4;

export function jiraClient(request, route) {
  async function read(path, options) {
    let response;
    try {
      response = await request(path, options);
    } catch (error) {
      if (error?.name === 'AssertionError') throw error;
      throw new Error(
        'Jira user authorization is required. Open Change Radar inside Jira once to grant app consent in Connected Apps, then retry.'
      );
    }
    if (!response.ok) {
      const hint = {
        401: 'Open Change Radar in Jira and grant app access, then retry.',
        403: 'Check your Jira permissions and app access.',
        404: 'Check the project key and your Jira access.',
        429: 'Jira rate-limited the request. Try again shortly.'
      }[response.status] ?? 'Retry from Jira.';
      throw new Error(`Jira returned HTTP ${response.status}. ${hint}`);
    }
    return response.json();
  }

  return {
    versions: key => read(route`/rest/api/3/project/${key}/versions`),
    async search(jql) {
      const issues = new Map();
      let nextPageToken;
      let isLast;
      for (let page = 0; page < PAGE_LIMIT; page++) {
        const result = await read(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jql, fields: FIELDS, properties: [CHANGE_PROPERTY, DEPLOY_PROPERTY],
            maxResults: PAGE_SIZE, nextPageToken
          })
        });
        for (const issue of result.issues ?? []) issues.set(issue.id ?? issue.key, issue);
        ({ nextPageToken, isLast } = result);
        if (isLast || !nextPageToken) break;
      }
      return { issues: [...issues.values()], partial: isLast !== true && Boolean(nextPageToken) };
    },
    async isAdmin() {
      const result = await read(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
      return result.permissions?.ADMINISTER?.havePermission === true;
    }
  };
}
