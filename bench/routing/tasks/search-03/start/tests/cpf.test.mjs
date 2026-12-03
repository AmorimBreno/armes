import test from "node:test";
import assert from "node:assert/strict";
import { validarCpf } from "../src/validators/cpf.mjs";

test("cpf válido", () => assert.equal(validarCpf("529.982.247-25"), true));
