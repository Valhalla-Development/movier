import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { getPersonDetailsByIMDBId, getTitleDetailsByIMDBId } from "./index";
import * as client from "./requestClient";

afterEach(() => mock.restore());
test("rejects unrelated provider records even with valid metadata", async () => {
    spyOn(client, "graphqlRequest")
        .mockResolvedValueOnce({ title: { id: "tt9999999", titleText: { text: "Wrong" } } })
        .mockResolvedValueOnce({ name: { id: "nm9999999", nameText: { text: "Wrong" } } });
    spyOn(client, "getRequest").mockResolvedValue({ data: "", status: 200 });
    await expect(getTitleDetailsByIMDBId("tt1234567")).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
    });
    await expect(getPersonDetailsByIMDBId("nm1234567")).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
    });
});
