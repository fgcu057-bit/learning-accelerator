import fg from 'fast-glob';
import path from 'path';
import { loadContentPack, loadTaxonomy, validate as validateIndex } from '../../../packages/content';

async function main() {
  const taxonomyPath = path.resolve('content/cpa/taxonomy.yaml');
  const itemPaths = await fg(['content/cpa/items/**/*.yaml', 'content/cpa/tasks/**/*.yaml'], { dot: false });

  const taxonomy = await loadTaxonomy(taxonomyPath);
  const { index, issues: loadIssues } = await loadContentPack(itemPaths, taxonomy);
  const validation = validateIndex(index, taxonomy);

  const allIssues = [...loadIssues, ...validation.issues];
  const errors = allIssues.filter((i) => i.severity === 'error');

  if (allIssues.length === 0) {
    console.log('Content validation passed: no issues found.');
  } else {
    console.log('Validation issues:');
    for (const issue of allIssues) {
      const location = issue.path ? `${issue.path}` : issue.itemId || '';
      console.log(`- [${issue.severity}] ${issue.message}${location ? ` (${location})` : ''}`);
    }
  }

  if (errors.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log(`Loaded items: ${Object.keys(index.byId).length}`);
}

main().catch((err) => {
  console.error('Validation failed with error:', err);
  process.exitCode = 1;
});
