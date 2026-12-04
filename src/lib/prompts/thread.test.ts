import { describe, expect, it } from 'vitest';
import { EXAMPLE_DOMAIN_MAX } from '#lib/data/types.ts';
import { threadUpdate } from './thread.ts';

const shop = 'Boutique en ligne (Order, OrderLine, Customer, PaymentGateway, Money)';

describe('threadUpdate', () => {
	it('adds the new objects the thread does not name yet', () => {
		expect(
			threadUpdate('« Nouveaux objets du fil rouge : Cart, Invoice et Money. »', shop)
		).toEqual({
			status: 'ready',
			kind: 'add',
			domain: `${shop} ; Cart, Invoice`,
			added: ['Cart', 'Invoice']
		});
	});

	it('matches whole names only, ignoring case', () => {
		// « Order » is in the thread, « OrderService » is not.
		expect(threadUpdate('Nouveaux objets du fil rouge : order, OrderService', shop)).toMatchObject({
			added: ['OrderService']
		});
		expect(threadUpdate('Nouveaux objets du fil rouge : Customer', shop)).toEqual({
			status: 'done'
		});
	});

	it('sets the thread of a subject that has none, never replaces one', () => {
		expect(threadUpdate('Fil rouge : Bibliothèque (Book, Loan).', undefined)).toEqual({
			status: 'ready',
			kind: 'set',
			domain: 'Bibliothèque (Book, Loan)',
			added: []
		});
		expect(threadUpdate('Fil rouge : Bibliothèque', 'Voyage')).toBeNull();
		expect(threadUpdate('Fil rouge : Voyage', 'Voyage')).toEqual({ status: 'done' });
	});

	it('refuses a thread longer than the subject allows', () => {
		const long = 'x'.repeat(EXAMPLE_DOMAIN_MAX);
		expect(threadUpdate('Nouveaux objets du fil rouge : Cart', long)).toEqual({
			status: 'tooLong'
		});
	});

	it('ignores other warnings', () => {
		expect(threadUpdate('Le lien vers la RFC est à vérifier.', shop)).toBeNull();
	});
});
