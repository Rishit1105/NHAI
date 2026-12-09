import pytest

from app import peers as P


def test_mad_z():
    assert P.mad_z(10, [10, 10, 10]) is None
    assert P.mad_z(11, [10, 10, 10]) == float("inf")
    assert abs(P.mad_z(20, [8, 9, 10, 11, 12])) > 3.5
    assert abs(P.mad_z(10.5, [8, 9, 10, 11, 12])) < 1


def boq(rate, item="Thermoplastic road marking"):
    return {"package": {"name": "X · s"}, "extracted": {"cost_estimate": {"file": "b.xlsx", "boq": [{"sheet": "Bill-1", "items": [
        {"code": "1", "desc": item, "unit": "sqm", "unit_std": "sqm", "qty": 100, "rate": rate, "amount": 100 * rate, "cells": {"rate": "E2"}}]}]}}}


@pytest.mark.parametrize("mine, flagged", [(7000, True), (800, False), (650, False), (100, True)])
def test_rate_outliers(mine, flagged):
    peer = [P.rates(boq(r)) for r in (690, 700, 710, 720, 705)]
    out = P.compare({"cid": "a"}, [], P.rates(boq(mine)), peer)
    assert out["items_compared"] == 1 and bool(out["outliers"]) is flagged
    if flagged:
        o = out["outliers"][0]
        assert o["median"] == 705 and o["ev"]["cell"] == "E2" and o["money"] == round((mine - 705) * 100)


def test_needs_enough_peers():
    out = P.compare({"cid": "a"}, [], P.rates(boq(7000)), [P.rates(boq(700))] * 3)
    assert out["items_compared"] == 0
