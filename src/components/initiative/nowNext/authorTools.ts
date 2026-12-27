// The words and the choice of the "More for authors" tools.
import type { TFunction } from '../../../i18n';
import type { AuthorTool } from '../../../types/pathway';

/** The words of an author tool. */
export function toolLabel(tool: AuthorTool, hasPlan: boolean, t: TFunction, atMandate = false): string {
  switch (tool) {
    case 'planDate':
      return hasPlan ? t('pathway.nowNext.changeDate', 'Change the date') : t('pathway.nowNext.planDate', 'Plan a date');
    case 'moveDate':
      return t('council.p.date.tool', 'Move a date later');
    case 'changeClose':
      return t('pathway.nowNext.changeClose', 'Change the closing time');
    case 'editProblem':
      return t('pathway.nowNext.editProblem', 'Edit the problem');
    case 'addMover':
      // At the Mandate nothing moves on: the person added can post news on the result.
      return atMandate
        ? t('council.h.addNewsWriter', 'Add someone who can post news')
        : t('pathway.nowNext.addMover', 'Add someone who can move it on');
    default:
      return t('pathway.nowNext.tellMembers', 'Tell the members');
  }
}

/** The tools this reader can use now. */
export function usableTools(tools: AuthorTool[], { canEditProblem, isStarter, canTell }: { canEditProblem: boolean; isStarter: boolean; canTell: boolean }): AuthorTool[] {
  return tools.filter((tool) =>
    tool === 'editProblem' ? canEditProblem : tool === 'addMover' ? isStarter : tool === 'tellMembers' ? canTell : true,
  );
}
